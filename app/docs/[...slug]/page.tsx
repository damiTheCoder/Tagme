import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  ALL_ARTICLES,
  getAdjacentArticles,
  getArticleBySlug,
} from "@/lib/docs";
import { extractToc } from "@/lib/docs/utils";
import { ArticleBody } from "@/components/docs/markdown";
import { PageFrame } from "@/components/docs/page-frame";

// Unknown slugs still enter this page so `notFound()` renders the docs-scoped
// 404 (`app/docs/not-found.tsx`) inside the documentation shell. Known slugs
// are prerendered from generateStaticParams below.

type Params = { params: Promise<{ slug: string[] }> };

export function generateStaticParams() {
  return ALL_ARTICLES.map((article) => ({
    slug: article.slug.split("/"),
  }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticleBySlug(slug.join("/"));
  if (!article) return { title: "Page not found" };
  return {
    title: article.title,
    description: article.description,
  };
}

export default async function DocsArticlePage({ params }: Params) {
  const { slug } = await params;
  const article = getArticleBySlug(slug.join("/"));
  if (!article) notFound();

  const toc = extractToc(article.content);
  const { prev, next } = getAdjacentArticles(article.slug);

  return (
    <PageFrame
      breadcrumbs={[
        { label: "Docs", href: "/docs" },
        { label: article.sectionTitle },
        { label: article.title },
      ]}
      eyebrow={article.sectionTitle}
      title={article.title}
      description={article.description}
      status={article.status}
      statusNote={article.statusNote}
      toc={toc}
      prev={prev}
      next={next}
    >
      <ArticleBody content={article.content} />
    </PageFrame>
  );
}
