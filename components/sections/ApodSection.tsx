import Image from "next/image";
import { Reveal } from "@/components/Reveal";
import { getApod } from "@/lib/apod";

function formatApodDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;

  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export async function ApodSection() {
  const apod = await getApod();
  if (!apod) return null;

  const isVideo = apod.mediaType === "video";

  return (
    <section id="apod" className="section" aria-labelledby="apod-heading">
      <Reveal>
        <p className="section-label">{"// Deep space feed"}</p>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 mb-8">
          <h2 id="apod-heading" className="text-3xl md:text-4xl font-bold">
            Astronomy Picture of the Day
          </h2>
          <p className="font-[family-name:var(--font-mono)] text-xs tracking-[0.15em] uppercase text-[var(--color-text-secondary)] m-0">
            {formatApodDate(apod.date)} · NASA APOD
          </p>
        </div>
      </Reveal>

      <Reveal delay={80}>
        <article className="panel grid lg:grid-cols-[1.45fr_1fr] gap-6 lg:gap-8 items-start">
          <figure className="m-0 min-w-0">
            <div className="relative aspect-[16/10] overflow-hidden rounded-sm border border-[var(--color-border)] bg-[var(--color-bg-base)]">
              {apod.imageUrl ? (
                <>
                  <Image
                    unoptimized
                    fill
                    sizes="(min-width: 1024px) 58vw, 100vw"
                    src={apod.imageUrl}
                    alt={apod.alt}
                    className="object-contain"
                  />
                  {isVideo && (
                    <span
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                      aria-hidden
                    >
                      <span className="flex h-16 w-16 items-center justify-center rounded-full border border-[var(--color-accent-cool)] bg-[rgba(5,8,20,0.72)] text-2xl text-[var(--color-accent-cool)] backdrop-blur-sm">
                        ▶
                      </span>
                    </span>
                  )}
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                  <span
                    className="text-4xl text-[var(--color-accent-cool)]"
                    aria-hidden
                  >
                    {isVideo ? "▶" : "✦"}
                  </span>
                  <span className="font-[family-name:var(--font-mono)] text-xs tracking-[0.2em] uppercase text-[var(--color-text-secondary)]">
                    {isVideo ? "Video transmission" : "Image unavailable"}
                  </span>
                  <span className="max-w-xs text-sm text-[var(--color-text-secondary)]">
                    {isVideo
                      ? "Today's APOD is a video. Open NASA's page to watch it."
                      : "Open NASA's page to view today's astronomy image."}
                  </span>
                </div>
              )}
            </div>
            <figcaption className="mt-3 flex flex-wrap justify-between gap-2 font-[family-name:var(--font-mono)] text-[0.625rem] tracking-[0.12em] uppercase text-[var(--color-text-secondary)]">
              <span>{isVideo ? "Video feed · Still preview" : "Optical feed"}</span>
              {apod.copyright && <span>Credit: {apod.copyright}</span>}
            </figcaption>
          </figure>

          <div className="min-w-0">
            <p className="font-[family-name:var(--font-mono)] text-[0.625rem] tracking-[0.2em] uppercase text-[var(--color-accent-cool)] mb-2">
              APOD / {apod.date}
            </p>
            <h3 className="text-2xl md:text-3xl font-bold mb-4 text-[var(--color-text-primary)]">
              {apod.title}
            </h3>
            <p className="text-[var(--color-text-secondary)] text-base leading-relaxed mb-5">
              {apod.explanation}
            </p>
            {apod.pageUrl && (
              <div className="flex flex-wrap gap-x-6 gap-y-2 font-[family-name:var(--font-mono)] text-xs tracking-wider uppercase">
                <a
                  href={apod.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {isVideo ? "Watch on APOD" : "View on APOD"}{" "}
                  <span aria-hidden>↗</span>
                </a>
              </div>
            )}
          </div>
        </article>
      </Reveal>
    </section>
  );
}
