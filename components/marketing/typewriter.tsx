"use client";

import { useEffect, useState } from "react";

type Props = {
  text: string;
};

/**
 * Types the text out, deletes it, and repeats. A fixed invisible copy reserves
 * the full width so the pill never resizes while characters appear.
 */
export function Typewriter({ text }: Props) {
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    let index = text.length;
    let deleting = true;
    let timer: ReturnType<typeof setTimeout>;

    const step = () => {
      if (cancelled) return;

      if (deleting) {
        index -= 1;
        if (index <= 0) {
          index = 0;
          deleting = false;
          setDisplay("");
          timer = setTimeout(step, 650);
          return;
        }
      } else {
        index += 1;
        if (index >= text.length) {
          index = text.length;
          deleting = true;
          setDisplay(text);
          timer = setTimeout(step, 2000);
          return;
        }
      }

      setDisplay(text.slice(0, index));
      timer = setTimeout(step, deleting ? 55 : 95);
    };

    timer = setTimeout(step, 1400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text]);

  return (
    <span className="relative inline-block align-baseline" aria-label={text}>
      <span aria-hidden className="invisible">
        {text}
      </span>
      <span className="absolute inset-0 flex items-center whitespace-nowrap">
        <span aria-hidden>{display}</span>
        <span
          aria-hidden
          className="animate-tagly-caret ml-[0.06em] inline-block h-[0.82em] w-[0.055em] translate-y-[0.04em] bg-[#3B1E8A]"
        />
      </span>
    </span>
  );
}
