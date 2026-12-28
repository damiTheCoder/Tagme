import "server-only";

import fs from "node:fs";
import path from "node:path";
import { DOC_NAV_SEED } from "./nav";
import type {
  DocArticle,
  DocNavItem,
  DocNavSection,
  SearchDoc,
} from "./types";
import { extractToc, markdownToSearchText } from "./utils";

const CONTENT_DIR = path.join(process.cwd(), "content", "docs");

function parseSectionFile(sectionId: string): Map<string, string> {
  const filePath = path.join(CONTENT_DIR, `${sectionId}.md`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing documentation content file: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  const map = new Map<string, string>();
  const marker = /^<!--\s*@article\s+([a-z0-9-]+)\s*-->\s*$/gm;
  const found: Array<{ id: string; start: number; end: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = marker.exec(raw)) !== null) {
    found.push({ id: match[1], start: match.index, end: match.index + match[0].length });
  }
  for (let i = 0; i < found.length; i++) {
    const current = found[i];
    const nextStart = i + 1 < found.length ? found[i + 1].start : raw.length;
    const body = raw.slice(current.end, nextStart).trim();
    if (body) map.set(current.id, body);
  }
  return map;
}

const sectionBodies = new Map<string, Map<string, string>>();
for (const section of DOC_NAV_SEED) {
  sectionBodies.set(section.id, parseSectionFile(section.id));
}

export const DOCS_NAV: DocNavSection[] = DOC_NAV_SEED.map((section) => ({
  id: section.id,
  title: section.title,
  items: section.items.map<DocNavItem>((item) => {
    const slug = `${section.id}/${item.id}`;
    const content = sectionBodies.get(section.id)?.get(item.id);
    if (!content) {
      throw new Error(`Missing documentation article body for "${slug}"`);
    }
    return {
      title: item.title,
      slug,
      href: `/docs/${slug}`,
      description: item.description,
      status: item.status,
      statusNote: item.statusNote,
    };
  }),
}));

export const ALL_ARTICLES: DocArticle[] = DOCS_NAV.flatMap((section) =>
  section.items.map((item) => ({
    slug: item.slug,
    href: item.href,
    title: item.title,
    description: item.description,
    sectionId: section.id,
    sectionTitle: section.title,
    status: item.status,
    statusNote: item.statusNote,
    content: sectionBodies.get(section.id)?.get(item.slug.split("/")[1]) ?? "",
  }))
);

const ARTICLE_BY_SLUG = new Map(ALL_ARTICLES.map((a) => [a.slug, a]));

export function getArticleBySlug(slug: string): DocArticle | null {
  return ARTICLE_BY_SLUG.get(slug) ?? null;
}

export type AdjacentArticle = { title: string; href: string };

export function getAdjacentArticles(slug: string): {
  prev: AdjacentArticle | null;
  next: AdjacentArticle | null;
} {
  const index = ALL_ARTICLES.findIndex((a) => a.slug === slug);
  if (index === -1) return { prev: null, next: null };
  const prev =
    index === 0
      ? { title: "Welcome to Tagly Documentation", href: "/docs" }
      : {
          title: ALL_ARTICLES[index - 1].title,
          href: ALL_ARTICLES[index - 1].href,
        };
  const next =
    index + 1 < ALL_ARTICLES.length
      ? {
          title: ALL_ARTICLES[index + 1].title,
          href: ALL_ARTICLES[index + 1].href,
        }
      : null;
  return { prev, next };
}

const LANDING_SEARCH_TEXT =
  "Welcome to Tagly Documentation. Everything you need to connect your business to Tagly, configure your WhatsApp presence, automate customer interactions, manage orders and facilitate payments. Getting Started set up your Tagly account and onboard your business. WhatsApp Integration connect your WhatsApp Business account. Managing Orders & Payments learn how to manage customer orders and facilitate payments through Tagly. How Tagly Works: Business Onboarding to WhatsApp Connection to Business Configuration to AI Customer Interaction to Order Management to Payment.";

const EXTRA_PAGES: SearchDoc[] = [
  {
    title: "Guides",
    href: "/docs/guides",
    section: "Documentation",
    description: "Task-focused walkthroughs for setup, WhatsApp, orders, payments, voice and the PWA.",
    text: "Guides setup account WhatsApp products orders payments voice PWA dashboard troubleshooting",
    headings: [],
  },
  {
    title: "Changelog",
    href: "/docs/changelog",
    section: "Documentation",
    description: "Current documentation baseline and verified platform capabilities.",
    text: "Changelog release notes current platform capabilities WhatsApp Embedded Signup coexistence Vapi voice PWA offline orders push notifications",
    headings: [],
  },
];

export const SEARCH_INDEX: SearchDoc[] = [
  {
    title: "Welcome to Tagly Documentation",
    href: "/docs",
    section: "Introduction",
    description: "Start here to set up, configure and integrate Tagly.",
    text: LANDING_SEARCH_TEXT,
    headings: ["Overview", "Starting points", "How Tagly Works"],
  },
  ...ALL_ARTICLES.map<SearchDoc>((article) => ({
    title: article.title,
    href: article.href,
    section: article.sectionTitle,
    description: article.description,
    status: article.status,
    statusNote: article.statusNote,
    text: markdownToSearchText(article.content).slice(0, 2400),
    headings: extractToc(article.content).map((h) => h.text),
  })),
  ...EXTRA_PAGES,
];
