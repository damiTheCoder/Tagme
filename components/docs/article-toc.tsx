"use client";

import { useEffect, useState } from "react";
import type { TocHeading } from "@/lib/docs/types";

export function ArticleToc({ headings }: { headings: TocHeading[] }) {
  const [activeId, setActiveId] = useState<string>("");

  useEffect(() => {
    if (headings.length === 0) return;
    let raf = 0;

    const update = () => {
      raf = 0;
      let current = "";
      for (const heading of headings) {
        const el = document.getElementById(heading.id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= 120) current = heading.id;
        else break;
      }
      if (!current) {
        const first = document.getElementById(headings[0].id);
        if (first && first.getBoundingClientRect().top < window.innerHeight * 0.6) {
          current = headings[0].id;
        }
      }
      setActiveId(current);
    };

    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [headings]);

  if (headings.length === 0) return null;

  return (
    <nav aria-label="On this page" className="text-sm">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
        On this page
      </p>
      <ul className="space-y-1 border-l border-zinc-200 dark:border-zinc-800">
        {headings.map((heading) => {
          const active = activeId === heading.id;
          return (
            <li key={heading.id}>
              <a
                href={`#${heading.id}`}
                className={`-ml-px block border-l py-1 leading-5 transition-colors ${
                  heading.level === 3 ? "pl-6 text-[13px]" : "pl-4"
                } ${
                  active
                    ? "border-[#0866FF] font-medium text-[#0866FF] dark:border-[#6EA8FF] dark:text-[#6EA8FF]"
                    : "border-transparent text-zinc-500 hover:border-zinc-400 hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100"
                }`}
              >
                {heading.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
