import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const fetchMock = vi.fn<typeof fetch>();

function apodItem(overrides: Record<string, unknown> = {}) {
  return {
    date: "2026-11-27",
    title: "The Moon Watchers",
    permalink:
      "https://science.nasa.gov/image-article/apod-2026-november-27-the-moon-watchers/",
    media_type: "image",
    explanation:
      "<strong>Explanation:</strong> On November 24, the Moon rose opposite the setting Sun.",
    credit:
      '<a href="https://www.instagram.com/marcella_giulia_pace/">Marcella Pace</a>',
    copyright:
      '<a href="https://www.instagram.com/marcella_giulia_pace/">Marcella Pace</a>',
    alt: "Full Moon rising over a stone wall.",
    url: "https://science.nasa.gov/image-article/apod-2026-november-27-the-moon-watchers/",
    hdurl:
      "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/Plenilunio1_2048r.jpg?w=2023&h=2048&fit=clip",
    basic_html:
      '<!doctype html><html><body><img src="https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/Plenilunio1_2048r.jpg"></body></html>',
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NASA APOD integration", () => {
  it("fetches the latest entry from the replacement feed and normalizes it", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([apodItem({ title: "  The Moon Watchers  " })]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result).toEqual({
      date: "2026-11-27",
      title: "The Moon Watchers",
      explanation: "On November 24, the Moon rose opposite the setting Sun.",
      mediaType: "image",
      imageUrl:
        "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/Plenilunio1_2048r.jpg?w=2023&h=2048&fit=clip",
      alt: "Full Moon rising over a stone wall.",
      pageUrl:
        "https://science.nasa.gov/image-article/apod-2026-november-27-the-moon-watchers/",
      copyright: "Marcella Pace",
    });

    const [requestUrl, init] = fetchMock.mock.calls[0];
    const parsed = new URL(String(requestUrl));
    expect(parsed.origin + parsed.pathname).toBe(
      "https://science.nasa.gov/wp-json/wp/v2/apod-basic",
    );
    expect(parsed.searchParams.get("per_page")).toBe("1");
    expect(parsed.searchParams.get("api_key")).toBeNull();
    expect(init).toMatchObject({ next: { revalidate: 1800 } });
  });

  it("accepts a single object as well as an array", async () => {
    fetchMock.mockResolvedValueOnce(Response.json(apodItem()));

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.title).toBe("The Moon Watchers");
  });

  it("keeps the still preview for video entries", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          media_type: "video",
          title: "SPHEREx Seeing Through Dust",
          hdurl:
            "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/spherex_1.2micron.png?w=3274&h=2040&fit=clip",
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.mediaType).toBe("video");
    expect(result?.imageUrl).toContain("spherex_1.2micron.png");
  });

  it("recovers the full image when hdurl is only a thumbnail", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          hdurl:
            "https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/november/meteor2017_Taylor_1200.jpg/jcr:content/renditions/cq5dam.thumbnail.48.48.png",
          basic_html:
            '<img src="https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/meteor2017_Taylor_1200.jpg">',
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.imageUrl).toBe(
      "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/meteor2017_Taylor_1200.jpg",
    );
  });

  it("recovers the real image when hdurl is the NASA logo placeholder", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          hdurl:
            "https://science.nasa.gov/wp-content/themes/nasa-child/assets/images/nasa-logo@2x.png",
          basic_html:
            '<img src="https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/Plenilunio1_2048r.jpg">',
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.imageUrl).toBe(
      "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/apod/apod/2026/november/Plenilunio1_2048r.jpg",
    );
  });

  it("drops image URLs from hosts outside the allowlist", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          hdurl: "https://evil.example/image.jpg",
          basic_html: undefined,
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result).not.toBeNull();
    expect(result?.imageUrl).toBeNull();
    expect(console.warn).toHaveBeenCalledWith(
      "APOD image host is not allowlisted: evil.example",
    );
  });

  it("drops page links from hosts outside the allowlist", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          permalink: "https://evil.example/apod",
          url: "https://evil.example/apod",
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.pageUrl).toBeNull();
  });

  it("falls back to url when permalink is not allowed", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          permalink: "https://evil.example/apod",
          url: "https://science.nasa.gov/image-article/fallback/",
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.pageUrl).toBe(
      "https://science.nasa.gov/image-article/fallback/",
    );
  });

  it("decodes HTML entities and strips markup from text fields", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          title: "The Moon&#039;s Watchers",
          explanation: "<p>Use &amp; enjoy the <em>night sky</em>.</p>",
          alt: "A &quot;moon&quot; over the wall.",
          copyright: "<em>A &amp; B</em>",
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.title).toBe("The Moon's Watchers");
    expect(result?.explanation).toBe("Use & enjoy the night sky.");
    expect(result?.alt).toBe('A "moon" over the wall.');
    expect(result?.copyright).toBe("A & B");
  });

  it("falls back to the title when alt text is missing", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([apodItem({ alt: undefined })]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.alt).toBe("The Moon Watchers");
  });

  it("maps unknown media types to other", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([apodItem({ media_type: "audio" })]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result?.mediaType).toBe("other");
  });

  it("handles a missing image and page URL", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([
        apodItem({
          hdurl: undefined,
          basic_html: undefined,
          permalink: undefined,
          url: undefined,
        }),
      ]),
    );

    const { getApod } = await import("./apod");
    const result = await getApod();

    expect(result).not.toBeNull();
    expect(result?.imageUrl).toBeNull();
    expect(result?.pageUrl).toBeNull();
  });

  it("returns null for an empty feed", async () => {
    fetchMock.mockResolvedValueOnce(Response.json([]));

    const { getApod } = await import("./apod");
    await expect(getApod()).resolves.toBeNull();
  });

  it("returns null when NASA responds with an error", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("upstream error", { status: 500 }),
    );

    const { getApod } = await import("./apod");
    await expect(getApod()).resolves.toBeNull();
  });

  it("returns null when the request fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network down"));

    const { getApod } = await import("./apod");
    await expect(getApod()).resolves.toBeNull();
  });

  it.each([
    ["empty object", {}],
    ["invalid date", apodItem({ date: "not-a-date" })],
    ["blank title", apodItem({ title: "   " })],
    ["blank explanation", apodItem({ explanation: "" })],
    ["missing title", apodItem({ title: undefined })],
  ])("returns null for a malformed payload: %s", async (_label, payload) => {
    fetchMock.mockResolvedValueOnce(Response.json(payload));

    const { getApod } = await import("./apod");
    await expect(getApod()).resolves.toBeNull();
  });
});
