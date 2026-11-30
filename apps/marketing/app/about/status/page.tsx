import { BreadcrumbJsonLd } from '@/components/BreadcrumbJsonLd';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { PAST_NOTICES } from '@/lib/past-notices';
import { CONTACT_FORM_URL, pageMetadata, REPO_URL } from '@livedoc/ui';

const STATUS_TITLE = 'Status · LiveDoc';
const STATUS_DESCRIPTION =
  'Operational status of the LiveDoc services: editor, API, realtime room, marketing site, telemetry dashboard, help centre, and database.';

export const metadata = pageMetadata({
  title: STATUS_TITLE,
  description: STATUS_DESCRIPTION,
  path: '/about/status',
});

// Lightweight first-party status page. v1 is intentionally a static
// snapshot of the architecture (one row per Cloudflare Worker / D1
// binding the product depends on) rather than a live health probe:
// every service is fronted by Cloudflare's global edge so the most
// honest "is it up" signal is whether the marketing site you're
// reading right now loaded. If a real incident lands we can edit
// this page in the same PR that fixes it, the same way a hosted
// status board would mark "Investigating" / "Resolved" notices. A
// later iteration can swap the placeholder dots for client-side
// pings against /api/health and the router-worker root, but that's
// a separate spec, not v1.

type Component = { name: string; description: string };

const COMPONENTS: Component[] = [
  {
    name: 'Marketing site',
    description:
      'The public landing site at https://docs.nu/. Static assets served by a Cloudflare Worker.',
  },
  {
    name: 'Editor (live app)',
    description:
      'The diagram editor at https://docs.nu/new. Static export served by a Cloudflare Worker.',
  },
  {
    name: 'Telemetry dashboard',
    description:
      'The public anonymous-events dashboard at https://docs.nu/telemetry. Static export served by a Cloudflare Worker.',
  },
  {
    name: 'Help centre',
    description:
      'The help centre at https://docs.nu/help. Static export served by a Cloudflare Worker.',
  },
  {
    name: 'API',
    description:
      'The backend at https://docs.nu/api. A Cloudflare Worker that owns the D1 binding.',
  },
  {
    name: 'Realtime room',
    description:
      'Per-document Durable Object that brokers cursor / selection / log ops. Lives inside the API Worker.',
  },
  {
    name: 'Database',
    description:
      'Cloudflare D1 (SQLite at the edge). Holds documents, tabs, change logs, share links, telemetry events.',
  },
  {
    name: 'Image storage',
    description:
      'Cloudflare R2. Stores uploaded image blobs (content-addressed, indexed in D1) and cached document snapshots.',
  },
  {
    name: 'Edge router',
    description:
      'Cloudflare Worker that stitches marketing, live, telemetry, help and api under one hostname via service bindings.',
  },
  {
    name: 'MCP server',
    description:
      'The AI-tools endpoint at https://mcp.docs.nu. A Cloudflare Worker wrapping the api via a service binding.',
  },
];

export default function StatusPage() {
  return (
    <>
      <BreadcrumbJsonLd name="Status" path="/about/status" />
      <Header surface="Status" />
      <main className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
        <h1 className="text-3xl tracking-tight text-slate-900 sm:text-4xl dark:text-slate-100">
          Service status
        </h1>
        <p className="mt-3 text-name text-slate-600 dark:text-slate-300">
          The pieces LiveDoc runs on, and how they&rsquo;re doing.
        </p>

        <div className="mt-8 flex items-center gap-3 rounded-surface border border-emerald-200 bg-emerald-50 p-6 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <span className="relative inline-flex">
            <span className="absolute inline-flex size-icon-chevron motion-safe:animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex size-icon-chevron rounded-full bg-emerald-500" />
          </span>
          <div>
            <p className="text-body text-emerald-900 dark:text-emerald-200">
              All systems operational
            </p>
            <p className="text-supporting text-emerald-800/80 dark:text-emerald-200/80">
              No open incidents. If you can read this page, the marketing site is up.
            </p>
          </div>
        </div>

        <ul className="mt-8 divide-y divide-slate-200 rounded-surface border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
          {COMPONENTS.map((c) => (
            <li
              key={c.name}
              className="flex flex-col items-start gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              {/* On a phone the badge sits under the text, so the description keeps the card's full
                  width instead of wrapping a host mid-word in a narrow column; min-w-0 + break-words
                  still wrap a long host rather than pushing the badge off a 320px phone. */}
              <div className="min-w-0">
                <p className="text-body text-slate-800 dark:text-slate-100">{c.name}</p>
                <p className="mt-0.5 break-words text-supporting text-slate-500 dark:text-slate-400">
                  {c.description}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-supporting text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Operational
              </span>
            </li>
          ))}
        </ul>

        <section aria-labelledby="past-notices" className="mt-12">
          <h2 id="past-notices" className="text-dialog-title text-slate-900 dark:text-slate-100">
            Past notices
          </h2>
          <ul className="mt-4 space-y-4">
            {PAST_NOTICES.map((n) => (
              <li
                key={n.id}
                id={n.id}
                className="rounded-surface border border-slate-200 bg-white px-6 py-4 dark:border-slate-700 dark:bg-slate-900"
              >
                <h3 className="text-body text-slate-800 dark:text-slate-100">{n.title}</h3>
                <p className="mt-0.5 text-supporting text-slate-500 dark:text-slate-400">
                  Resolved <time dateTime={n.resolved.iso}>{n.resolved.words}</time>
                </p>
                <p className="mt-2 text-supporting text-slate-600 dark:text-slate-300">{n.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-8 text-supporting text-slate-500 dark:text-slate-400">
          This page reflects the latest deployed state. Spotted something wrong? Tell us through the{' '}
          <a
            href={CONTACT_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-slate-800 dark:hover:text-slate-100"
          >
            contact form
          </a>{' '}
          or file an issue on{' '}
          <a
            href={`${REPO_URL}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-slate-800 dark:hover:text-slate-100"
          >
            GitHub
          </a>
          .
        </p>
      </main>
      <Footer />
    </>
  );
}
