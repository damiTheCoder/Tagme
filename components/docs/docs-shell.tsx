"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  CornerDownLeft,
  FileText,
  Menu,
  Search,
  X,
} from "lucide-react";
import type { DocNavSection, SearchDoc } from "@/lib/docs/types";
import { DocsThemeToggle } from "./theme-toggle";

const TOP_LINKS = [
  { label: "Documentation", href: "/docs" },
  { label: "API Reference", href: "/docs/api-reference/available-api-endpoints" },
  { label: "Guides", href: "/docs/guides" },
  { label: "Changelog", href: "/docs/changelog" },
];

function isTopLinkActive(pathname: string, href: string): boolean {
  if (href === "/docs") {
    return (
      pathname === "/docs" ||
      (!pathname.startsWith("/docs/api-reference") &&
        pathname !== "/docs/guides" &&
        pathname !== "/docs/changelog")
    );
  }
  if (href.startsWith("/docs/api-reference")) return pathname.startsWith("/docs/api-reference");
  return pathname === href;
}

function Brand() {
  return (
    <Link href="/docs" className="flex shrink-0 items-center gap-2.5">
      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0866FF] text-[15px] font-bold leading-none text-white">
        T
      </span>
      <span className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
        Tagly <span className="font-normal text-zinc-500 dark:text-zinc-400">Docs</span>
      </span>
    </Link>
  );
}

function SidebarNav({
  sections,
  pathname,
  onNavigate,
}: {
  sections: DocNavSection[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Documentation" className="pb-12">
      {sections.map((section) => (
        <div key={section.id} className="mb-5">
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            {section.title}
          </p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`block rounded-md px-3 py-[7px] text-[13.5px] leading-5 transition-colors ${
                      active
                        ? "bg-blue-50 font-medium text-[#0866FF] dark:bg-blue-950/40 dark:text-[#6EA8FF]"
                        : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100"
                    }`}
                  >
                    {item.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function scoreDoc(doc: SearchDoc, tokens: string[]): number {
  const title = doc.title.toLowerCase();
  const description = doc.description.toLowerCase();
  const section = doc.section.toLowerCase();
  const headings = doc.headings.join(" ").toLowerCase();
  const body = doc.text.toLowerCase();
  const haystack = `${title} ${description} ${section} ${headings} ${body}`;
  if (!tokens.every((t) => haystack.includes(t))) return 0;

  let score = 0;
  for (const token of tokens) {
    if (title === token) score += 30;
    if (title.startsWith(token)) score += 18;
    else if (title.includes(token)) score += 12;
    if (headings.includes(token)) score += 5;
    if (description.includes(token)) score += 4;
    if (section.includes(token)) score += 2;
    const occurrences = body.split(token).length - 1;
    score += Math.min(occurrences, 5);
  }
  return score;
}

function buildSnippet(doc: SearchDoc, tokens: string[]): string {
  const lower = doc.text.toLowerCase();
  let index = -1;
  for (const token of tokens) {
    const found = lower.indexOf(token);
    if (found !== -1 && (index === -1 || found < index)) index = found;
  }
  if (index === -1) return doc.description;
  const start = Math.max(0, index - 48);
  const end = Math.min(doc.text.length, index + 110);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < doc.text.length ? "…" : "";
  return `${prefix}${doc.text.slice(start, end).trim()}${suffix}`;
}

export function DocsShell({
  sections,
  searchDocs,
  children,
}: {
  sections: DocNavSection[];
  searchDocs: SearchDoc[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const tokens = useMemo(
    () => query.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [query]
  );
  const results = useMemo(() => {
    if (tokens.length === 0) return [];
    return searchDocs
      .map((doc) => ({ doc, score: scoreDoc(doc, tokens) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 9)
      .map((entry) => entry.doc);
  }, [searchDocs, tokens]);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery("");
    setHighlighted(0);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => {
          setQuery("");
          setHighlighted(0);
          return !open;
        });
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setQuery("");
        setHighlighted(0);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
  }, [searchOpen]);

  useEffect(() => {
    setHighlighted(0);
  }, [query]);

  useEffect(() => {
    const locked = searchOpen || mobileOpen;
    if (!locked) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [searchOpen, mobileOpen]);

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlighted((index) =>
        results.length === 0 ? 0 : Math.min(results.length - 1, index + 1)
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" && results[highlighted]) {
      event.preventDefault();
      window.location.assign(results[highlighted].href);
      closeSearch();
    }
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-50 h-[60px] border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-full max-w-[1600px] items-center gap-3 px-4 lg:gap-5 lg:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open documentation navigation"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 lg:hidden dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <Menu size={19} />
          </button>

          <Brand />

          <nav className="ml-2 hidden items-center gap-1 lg:flex" aria-label="Top">
            {TOP_LINKS.map((link) => {
              const active = isTopLinkActive(pathname, link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-md px-2.5 py-1.5 text-[13.5px] transition-colors ${
                    active
                      ? "bg-zinc-100 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-white"
                      : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden h-9 w-44 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 text-left text-[13px] text-zinc-500 transition-colors hover:border-zinc-300 hover:bg-white hover:text-zinc-700 md:flex xl:w-60 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
            >
              <Search size={14} className="shrink-0" />
              <span className="flex-1 truncate">Search documentation</span>
              <kbd className="hidden shrink-0 rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 xl:inline dark:border-zinc-700 dark:bg-zinc-800">
                ⌘K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search documentation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 md:hidden dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-900"
            >
              <Search size={16} />
            </button>

            <DocsThemeToggle />

            <a
              href="/"
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-[#0866FF] px-3 text-[13px] font-medium text-white transition-colors hover:bg-[#0052CC] sm:inline-flex"
            >
              Tagly Platform
              <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        <aside className="sticky top-[60px] hidden h-[calc(100vh-60px)] w-[280px] shrink-0 overflow-y-auto border-r border-zinc-200 px-4 py-6 lg:block dark:border-zinc-800">
          <SidebarNav sections={sections} pathname={pathname} />
        </aside>

        <div className="min-w-0 flex-1">{children}</div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-[310px] max-w-[86vw] flex-col border-r border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
              <Brand />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-5">
              <div className="mb-5 grid grid-cols-2 gap-1.5 border-b border-zinc-200 pb-5 dark:border-zinc-800">
                {TOP_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-md px-2.5 py-2 text-[13px] transition-colors ${
                      isTopLinkActive(pathname, link.href)
                        ? "bg-blue-50 font-medium text-[#0866FF] dark:bg-blue-950/40 dark:text-[#6EA8FF]"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
                <a
                  href="/"
                  className="col-span-2 inline-flex items-center gap-1.5 rounded-md bg-[#0866FF] px-2.5 py-2 text-[13px] font-medium text-white"
                >
                  Tagly Platform
                  <ArrowUpRight size={14} />
                </a>
              </div>
              <SidebarNav
                sections={sections}
                pathname={pathname}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
          </div>
        </div>
      )}

      {searchOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[10vh] sm:pt-[14vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Search documentation"
        >
          <button
            type="button"
            aria-label="Close search"
            className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]"
            onClick={closeSearch}
          />
          <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
              <Search size={17} className="shrink-0 text-zinc-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder="Search documentation…"
                aria-label="Search documentation"
                className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
              />
              <kbd className="hidden shrink-0 rounded border border-zinc-200 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline dark:border-zinc-700">
                ESC
              </kbd>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2">
              {tokens.length === 0 && (
                <div className="px-3 py-8 text-center">
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Search for a feature, endpoint, error or concept.
                  </p>
                  <p className="mt-2 text-xs text-zinc-400 dark:text-zinc-500">
                    Try “WhatsApp coexistence”, “/api/chat/interact” or “Bachs webhook”.
                  </p>
                </div>
              )}
              {tokens.length > 0 && results.length === 0 && (
                <div className="px-3 py-8 text-center">
                  <p className="text-sm text-zinc-600 dark:text-zinc-300">
                    No results for “{query.trim()}”.
                  </p>
                  <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
                    Try a shorter keyword such as “webhook”, “orders” or “payment”.
                  </p>
                </div>
              )}
              {results.length > 0 && (
                <ul className="space-y-0.5" role="listbox">
                  {results.map((doc, index) => {
                    const active = index === highlighted;
                    return (
                      <li key={doc.href} role="option" aria-selected={active}>
                        <Link
                          href={doc.href}
                          onClick={closeSearch}
                          onMouseEnter={() => setHighlighted(index)}
                          className={`block rounded-lg px-3 py-2.5 transition-colors ${
                            active
                              ? "bg-blue-50 dark:bg-blue-950/40"
                              : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <FileText
                              size={13}
                              className={active ? "text-[#0866FF]" : "text-zinc-400"}
                            />
                            <span className="truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
                              {doc.title}
                            </span>
                            <span className="ml-auto shrink-0 text-[11px] text-zinc-400">
                              {doc.section}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 pl-[21px] text-xs leading-5 text-zinc-500 dark:text-zinc-400">
                            {buildSnippet(doc, tokens)}
                          </p>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50/70 px-4 py-2 text-[11px] text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/60">
              <span className="flex items-center gap-1.5">
                <BookOpen size={12} /> {searchDocs.length} pages indexed
              </span>
              <span className="hidden items-center gap-1.5 sm:flex">
                <CornerDownLeft size={12} /> to open · ↑↓ to navigate
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
