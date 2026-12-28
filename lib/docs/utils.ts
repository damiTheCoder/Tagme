import type { TocHeading } from "./types";

export function slugifyHeading(value: string): string {
  return value
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[*_~]/g, "")
    .replace(/&[a-z]+;/g, " ")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Extract h2/h3 headings from markdown while ignoring fenced code blocks.
 * A small state machine keeps `#` comments inside bash fences out of the TOC.
 */
export function extractToc(content: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const seen = new Map<string, number>();
  let inFence = false;
  let fenceMarker = "";

  for (const rawLine of content.split("\n")) {
    const line = rawLine.trimEnd();
    const fence = /^(\s*)(```+|~~~+)/.exec(line);
    if (fence) {
      const marker = fence[2][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
        fenceMarker = "";
      }
      continue;
    }
    if (inFence) continue;

    const match = /^(##|###)\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const level = match[1] === "##" ? 2 : 3;
    const text = match[2].trim();
    const base = slugifyHeading(text);
    if (!base) continue;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count + 1}`;
    headings.push({ id, text, level });
  }

  return headings;
}

/** Convert a markdown string into compact plain text for client-side search. */
export function markdownToSearchText(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/:::[a-z]+(?:\[[^\]]*\])?/gi, " ")
    .replace(/^:::\s*$/gm, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, " ")
    .replace(/^\s*[-*+]\s+/gm, " ")
    .replace(/^\s*\d+\.\s+/gm, " ")
    .replace(/[>*_`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
