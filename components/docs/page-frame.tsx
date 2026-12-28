import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronRight } from "lucide-react";
import type { Breadcrumb, DocStatus, TocHeading } from "@/lib/docs/types";
import { ArticleToc } from "./article-toc";

const STATUS_META: Record<
  DocStatus,
  { label: string; badge: string; note: string }
> = {
  available: {
    label: "Available",
    badge:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300",
    note: "border-emerald-200 bg-emerald-50/60 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-100",
  },
  partial: {
    label: "Partially implemented",
    badge:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300",
    note: "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-100",
  },
  "not-implemented": {
    label: "Not implemented",
    badge:
      "border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    note: "border-zinc-300 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900/70 dark:text-zinc-200",
  },
  internal: {
    label: "Internal",
    badge:
      "border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400",
    note: "border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300",
  },
};

export function StatusBadge({ status }: { status?: DocStatus }) {
  if (!status) return null;
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.badge}`}
    >
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${
          status === "available"
            ? "bg-emerald-500"
            : status === "partial"
              ? "bg-amber-500"
              : "bg-zinc-400"
        }`}
      />
      {meta.label}
    </span>
  );
}

export function Breadcrumbs({ items }: { items: Breadcrumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-6">
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-zinc-500 dark:text-zinc-400">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1.5">
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={last ? "page" : undefined}
                  className={last ? "font-medium text-zinc-700 dark:text-zinc-200" : undefined}
                >
                  {item.label}
                </span>
              )}
              {!last && (
                <ChevronRight
                  size={13}
                  className="shrink-0 text-zinc-300 dark:text-zinc-600"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function StatusNotice({
  status,
  note,
}: {
  status?: DocStatus;
  note?: string;
}) {
  if (!status || !note) return null;
  const meta = STATUS_META[status];
  return (
    <div className={`mt-5 rounded-lg border px-4 py-3 text-sm leading-6 ${meta.note}`}>
      <span className="font-semibold">{meta.label}: </span>
      {note}
    </div>
  );
}

export function ArticleHeader({
  eyebrow,
  title,
  description,
  status,
  statusNote,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  status?: DocStatus;
  statusNote?: string;
}) {
  return (
    <header className="mb-8">
      {eyebrow && (
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-[#0866FF] dark:text-[#6EA8FF]">
          {eyebrow}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-zinc-900 dark:text-zinc-50">
          {title}
        </h1>
        <StatusBadge status={status} />
      </div>
      {description && (
        <p className="mt-3 text-[16px] leading-7 text-zinc-500 dark:text-zinc-400">
          {description}
        </p>
      )}
      <StatusNotice status={status} note={statusNote} />
    </header>
  );
}

export type PageFrameProps = {
  breadcrumbs: Breadcrumb[];
  eyebrow?: string;
  title: string;
  description?: string;
  status?: DocStatus;
  statusNote?: string;
  toc?: TocHeading[];
  prev?: { title: string; href: string } | null;
  next?: { title: string; href: string } | null;
  children: ReactNode;
  wide?: boolean;
};

export function PageFrame({
  breadcrumbs,
  eyebrow,
  title,
  description,
  status,
  statusNote,
  toc,
  prev,
  next,
  children,
  wide = false,
}: PageFrameProps) {
  const showToc = Boolean(toc && toc.length > 0);

  return (
    <div className="mx-auto flex w-full max-w-[1440px] gap-10 px-5 pb-24 pt-8 sm:px-8 lg:px-10 xl:px-12">
      <main className="min-w-0 flex-1">
        <div className={wide ? "max-w-none" : "max-w-[820px]"}>
          <Breadcrumbs items={breadcrumbs} />
          <ArticleHeader
            eyebrow={eyebrow}
            title={title}
            description={description}
            status={status}
            statusNote={statusNote}
          />
          <article className={wide ? "" : "min-w-0"}>{children}</article>
          {(prev || next) && (
            <nav
              aria-label="Article navigation"
              className="mt-14 grid gap-3 border-t border-zinc-200 pt-6 sm:grid-cols-2 dark:border-zinc-800"
            >
              {prev ? (
                <Link
                  href={prev.href}
                  className="group flex flex-col gap-1 rounded-lg border border-zinc-200 px-4 py-3 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/60"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <ArrowLeft size={13} className="transition-transform group-hover:-translate-x-0.5" />
                    Previous
                  </span>
                  <span className="text-[14px] font-medium text-zinc-900 group-hover:text-[#0866FF] dark:text-zinc-100 dark:group-hover:text-[#6EA8FF]">
                    {prev.title}
                  </span>
                </Link>
              ) : (
                <span aria-hidden className="hidden sm:block" />
              )}
              {next && (
                <Link
                  href={next.href}
                  className="group flex flex-col gap-1 rounded-lg border border-zinc-200 px-4 py-3 text-right transition-colors hover:border-zinc-300 hover:bg-zinc-50 sm:col-start-2 dark:border-zinc-800 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/60"
                >
                  <span className="inline-flex items-center justify-end gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Next
                    <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                  <span className="text-[14px] font-medium text-zinc-900 group-hover:text-[#0866FF] dark:text-zinc-100 dark:group-hover:text-[#6EA8FF]">
                    {next.title}
                  </span>
                </Link>
              )}
            </nav>
          )}
        </div>
      </main>

      {showToc && (
        <aside className="hidden w-[230px] shrink-0 xl:block">
          <div className="sticky top-[84px] max-h-[calc(100vh-108px)] overflow-y-auto pb-8 pr-1">
            <ArticleToc headings={toc ?? []} />
          </div>
        </aside>
      )}
    </div>
  );
}
