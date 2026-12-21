import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

type Props = {
  title: string;
  updated: string;
  children: React.ReactNode;
};

/**
 * Shared shell for the legal pages. Kept light and typographic so the policy
 * text stays readable and prints cleanly, which also helps app reviewers.
 */
export function LegalShell({ title, updated, children }: Props) {
  const year = new Date().getFullYear();

  return (
    <div className="flex min-h-screen flex-col bg-white text-zinc-800">
      <header className="border-b border-zinc-100">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-6 py-5">
          <Link href="/" aria-label="Tagly home">
            <Image
              src="/tagly.png"
              alt="Tagly"
              width={520}
              height={241}
              priority
              className="h-auto w-[92px]"
            />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-500 transition-colors hover:text-[#0866FF]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-16 pt-10">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">
          {title}
        </h1>
        <p className="mt-2 text-sm text-zinc-500">Last updated: {updated}</p>
        <div className="legal-prose mt-8 max-w-none">{children}</div>
      </main>

      <footer className="border-t border-zinc-100">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-6 py-8 text-sm text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p>
              Tagly is operated by{" "}
              <strong className="font-semibold text-zinc-700">
                Tagly Software Services
              </strong>
              .
            </p>
            <p>© {year} Tagly. All rights reserved.</p>
          </div>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href="/about" className="hover:text-[#0866FF]">
              About
            </Link>
            <Link href="/privacy" className="hover:text-[#0866FF]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[#0866FF]">
              Terms of Service
            </Link>
            <a href="mailto:send@usetagly.link" className="hover:text-[#0866FF]">
              send@usetagly.link
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
