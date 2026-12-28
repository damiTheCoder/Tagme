import Link from "next/link";
import { ArrowLeft, FileQuestion } from "lucide-react";

export default function DocsNotFound() {
  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col items-start px-5 pb-24 pt-16 sm:px-8 lg:px-10 xl:px-12">
      <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-200 text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
        <FileQuestion size={20} />
      </span>
      <p className="mt-5 text-[12px] font-mono text-zinc-400 dark:text-zinc-500">
        404
      </p>
      <h1 className="mt-1 text-[30px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
        Page not found
      </h1>
      <p className="mt-3 max-w-lg text-[15px] leading-7 text-zinc-600 dark:text-zinc-400">
        The documentation page you are looking for does not exist or has moved.
        Try searching with{" "}
        <kbd className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
          ⌘K
        </kbd>{" "}
        or go back to the documentation home.
      </p>
      <Link
        href="/docs"
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#0866FF] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0052CC]"
      >
        <ArrowLeft size={15} />
        Back to documentation
      </Link>
    </div>
  );
}
