import "server-only";
import { safeHttpsUrl } from "./safe-url";

/**
 * NASA Astronomy Picture of the Day — server-side fetch and normalization.
 *
 * NASA is retiring the legacy api.nasa.gov APOD endpoint on 2026-12-01. That
 * endpoint currently returns 500s for the latest entry and a NASA logo in its
 * image fields, so this integration uses NASA's replacement WordPress feed.
 * The replacement feed is public and does not use an API key.
 */

const APOD_API_URL = "https://science.nasa.gov/wp-json/wp/v2/apod-basic";
const REQUEST_TIMEOUT_MS = 8_000;
export const APOD_REVALIDATE_SECONDS = 1800;

export const APOD_IMAGE_HOSTS = ["assets.science.nasa.gov"] as const;
export const APOD_PAGE_HOSTS = ["science.nasa.gov"] as const;

export interface ApodData {
  date: string;
  title: string;
  explanation: string;
  mediaType: "image" | "video" | "other";
  imageUrl: string | null;
  alt: string;
  pageUrl: string | null;
  copyright: string | null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  copy: "©",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  reg: "®",
  rsquo: "’",
  trade: "™",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint) && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : "";
    })
    .replace(/&#(\d+);/g, (_match, decimal: string) => {
      const codePoint = Number.parseInt(decimal, 10);
      return Number.isFinite(codePoint) && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : "";
    })
    .replace(
      /&([a-z]+);/gi,
      (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match,
    );
}

/** Convert NASA's HTML explanation/credit fields into display-safe text. */
function htmlToText(value: string): string {
  const withoutTags = value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6])>/gi, " ")
    .replace(/<[^>]*>/g, "");

  return decodeEntities(withoutTags).replace(/\s+/g, " ").trim();
}

/** Recover the full image when the feed returns a thumbnail or logo URL. */
function extractFullImage(html: unknown): string | null {
  if (typeof html !== "string") return null;

  const apodImage = html.match(
    /<img\b[^>]*\bsrc=["']([^"']*\/apod\/apod\/[^"']*)["']/i,
  );
  const anyImage = html.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  const source = apodImage?.[1] ?? anyImage?.[1];
  return source ? decodeEntities(source) : null;
}

function warnRejectedImageHost(value: string) {
  try {
    console.warn(`APOD image host is not allowlisted: ${new URL(value).hostname}`);
  } catch {
    // Ignore malformed URLs; the image will simply be omitted.
  }
}

/**
 * Validate and normalize one item from the replacement APOD feed. Returns null
 * when required fields are missing so the section can be omitted cleanly.
 */
export function normalizeApod(value: unknown): ApodData | null {
  if (!isRecord(value)) return null;

  const {
    date,
    title,
    explanation,
    media_type: mediaTypeRaw,
    url,
    permalink,
    hdurl,
    basic_html: basicHtml,
    alt,
    copyright,
    credit,
  } = value;

  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const normalizedTitle = typeof title === "string" ? htmlToText(title) : "";
  if (!normalizedTitle) return null;

  const normalizedExplanation =
    typeof explanation === "string"
      ? htmlToText(explanation).replace(/^Explanation:\s*/i, "")
      : "";
  if (!normalizedExplanation) return null;

  const mediaType: ApodData["mediaType"] =
    mediaTypeRaw === "image"
      ? "image"
      : mediaTypeRaw === "video"
        ? "video"
        : "other";

  const hdurlText = typeof hdurl === "string" ? hdurl : "";
  const needsHtmlFallback =
    !hdurlText ||
    /thumbnail\.\d+\.\d+/i.test(hdurlText) ||
    /nasa-logo/i.test(hdurlText);

  const imageCandidate = needsHtmlFallback
    ? extractFullImage(basicHtml)
    : hdurlText;
  const imageUrl = safeHttpsUrl(imageCandidate, APOD_IMAGE_HOSTS);
  if (!imageUrl && !needsHtmlFallback && hdurlText) {
    warnRejectedImageHost(hdurlText);
  }

  const pageUrl =
    safeHttpsUrl(permalink, APOD_PAGE_HOSTS) ??
    safeHttpsUrl(url, APOD_PAGE_HOSTS);

  const creditSource =
    typeof copyright === "string" && copyright.trim()
      ? copyright
      : typeof credit === "string"
        ? credit
        : "";
  const copyrightText = htmlToText(creditSource)
    .replace(/^Credit:\s*/i, "")
    .trim();

  const altText = typeof alt === "string" ? htmlToText(alt) : "";

  return {
    date,
    title: normalizedTitle,
    explanation: normalizedExplanation,
    mediaType,
    imageUrl,
    alt: altText || normalizedTitle,
    pageUrl,
    copyright: copyrightText || null,
  };
}

/**
 * Fetch the latest APOD entry. Failures are logged and return null so the rest
 * of the homepage still renders; ISR retries on the next revalidation.
 */
export async function getApod(): Promise<ApodData | null> {
  const url = new URL(APOD_API_URL);
  url.searchParams.set("per_page", "1");

  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: APOD_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`NASA APOD request failed: ${response.status}`);
    }

    const data: unknown = await response.json();
    const item = Array.isArray(data) ? data[0] : data;
    return normalizeApod(item);
  } catch (error) {
    console.error("NASA APOD API error:", error);
    return null;
  }
}
