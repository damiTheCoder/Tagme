"use client";

import { useEffect } from "react";

/**
 * Adds a scroll-reveal effect to elements marked with `data-reveal`.
 *
 * Elements already in the viewport on mount are left untouched (no flash of
 * hidden content). Elements below the fold get `reveal-pending` and animate in
 * the first time they intersect. Users who prefer reduced motion get no
 * animation at all.
 */
export function ScrollReveal() {
  useEffect(() => {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>("[data-reveal]")
    );
    if (elements.length === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const pending: HTMLElement[] = [];
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) continue;
      element.classList.add("reveal-pending");
      pending.push(element);
    }
    if (pending.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -6% 0px" }
    );

    for (const element of pending) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return null;
}
