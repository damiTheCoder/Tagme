export type DocStatus = "available" | "partial" | "not-implemented" | "internal";

export type DocNavItem = {
  title: string;
  /** Full slug used in /docs/<slug>. */
  slug: string;
  href: string;
  description: string;
  status?: DocStatus;
  statusNote?: string;
};

export type DocNavSection = {
  id: string;
  title: string;
  items: DocNavItem[];
};

export type DocArticle = {
  slug: string;
  href: string;
  title: string;
  description: string;
  sectionId: string;
  sectionTitle: string;
  status?: DocStatus;
  statusNote?: string;
  content: string;
};

export type TocHeading = {
  id: string;
  text: string;
  level: 2 | 3;
};

export type SearchDoc = {
  title: string;
  href: string;
  section: string;
  description: string;
  status?: DocStatus;
  statusNote?: string;
  text: string;
  headings: string[];
};

export type Breadcrumb = {
  label: string;
  href?: string;
};
