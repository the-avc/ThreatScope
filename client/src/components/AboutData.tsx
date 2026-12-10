import { useRef } from "react";
import {
  AUTHOR,
  AUTHOR_URL,
  LAYERS,
  LAYER_INFO,
  REPO_URL,
  secondaryButton,
} from "../lib/utils";

// The "About the data" button, plus the explanation box (dialog) it opens.
// It uses the browser's own <dialog> element, which already handles keyboard focus, closing with
// Esc and the dimmed background, so we don't need any state for "is it open?".
export function AboutData() {
  // dialog.current is the <dialog> element on the page (React fills it in via ref={dialog})
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label="About the data"
        title="What the arcs and numbers mean"
        className={`${secondaryButton} flex items-center gap-1.5 px-2 sm:px-3`}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        {/* Phones show just the icon, next to the "Controls" button. */}
        <span className="hidden sm:inline">About the data</span>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="about-data-title"
        // A click on the dimmed area outside the box closes it.
        onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="fixed inset-0 m-auto h-fit max-h-[85dvh] w-[min(38rem,calc(100%-2rem))] overflow-y-auto rounded-lg border border-slate-300 bg-white text-left text-slate-700 shadow-xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
      >
        <div className="p-5 text-sm leading-relaxed">
          <div className="sticky -top-5 -mx-5 -mt-5 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 pt-5 pb-3 dark:border-slate-800 dark:bg-slate-950">
            <h2
              id="about-data-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              About the data
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className={secondaryButton}
            >
              Close
            </button>
          </div>

          <Section title="What the arcs show">
            Each arc goes from an origin country to a target country. Its
            thickness is that pair&apos;s share of all the DDoS attack traffic
            Cloudflare reported for the chosen layer and period. The globe shows
            up to the top 200 pairs.
          </Section>

          <Section title="Not live traffic">
            Cloudflare Radar publishes totals for a rolling period (the last 1
            to 90 days). The moving streaks only show direction. They are not
            individual attacks, and their timing means nothing.
          </Section>

          <Section title="Shares, not counts">
            A value of 6.9% means that pair made up 6.9% of the attack traffic
            Cloudflare saw in that layer and period. Cloudflare doesn&apos;t
            publish attack counts for these rankings.
          </Section>

          {LAYERS.map((layer) => (
            <Section key={layer} title={LAYER_INFO[layer].title}>
              {LAYER_INFO[layer].summary} {LAYER_INFO[layer].origin}{" "}
              {LAYER_INFO[layer].target}
            </Section>
          ))}

          <Section title="Special cases">
            Tor (T1) and unknown (XX) origins have no country, so they are drawn
            in grey from a placeholder point in Antarctica. Pairs where origin
            and target are the same country are shown as a ring.
          </Section>

          <Section title="How fresh it is">
            When you open the page, ThreatScope asks Cloudflare for newer data
            if what it has is more than 15 minutes old (periods up to 14 days)
            or 60 minutes old (longer periods). The header shows when Cloudflare
            last updated the data (&quot;Source updated&quot;) and when
            ThreatScope last fetched it (&quot;Fetched&quot;). Times are in IST.
          </Section>

          <Section title="Limits">
            Only attacks seen and mitigated by Cloudflare are counted, so this
            is not the whole internet. Data is per country only. The target
            country is where the attacked customer is billed, not necessarily
            where its servers are.
          </Section>

          <Section title="Sources">
            Attack data:{" "}
            <a
              href="https://radar.cloudflare.com/"
              target="_blank"
              rel="noreferrer"
              className="text-sky-700 underline underline-offset-2 dark:text-sky-400"
            >
              Cloudflare Radar
            </a>{" "}
            (CC BY-NC 4.0). Map:{" "}
            <a
              href="https://www.naturalearthdata.com/"
              target="_blank"
              rel="noreferrer"
              className="text-sky-700 underline underline-offset-2 dark:text-sky-400"
            >
              Natural Earth
            </a>{" "}
            (public domain).
          </Section>

          <Section title="Made by">
            ThreatScope is built by{" "}
            <a
              href={AUTHOR_URL}
              target="_blank"
              rel="noreferrer"
              className="text-sky-700 underline underline-offset-2 dark:text-sky-400"
            >
              {AUTHOR}
            </a>
            . The source code is on{" "}
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="text-sky-700 underline underline-offset-2 dark:text-sky-400"
            >
              GitHub
            </a>
            .
          </Section>
        </div>
      </dialog>
    </>
  );
}

// One titled paragraph. `children` is whatever is written between <Section> and </Section>.
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4">
      <h3 className="font-medium text-slate-900 dark:text-white">{title}</h3>
      <p className="mt-1">{children}</p>
    </section>
  );
}
