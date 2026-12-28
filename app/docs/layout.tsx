import type { Metadata } from "next";
import { DocsShell } from "@/components/docs/docs-shell";
import { DOCS_NAV, SEARCH_INDEX } from "@/lib/docs";

export const metadata: Metadata = {
  title: {
    default: "Tagly Docs",
    template: "%s | Tagly Docs",
  },
  description:
    "Documentation for Tagly: connect WhatsApp, configure AI customer interactions, manage products and orders, take payments, run the voice agent and use the dashboard.",
};

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DocsShell sections={DOCS_NAV} searchDocs={SEARCH_INDEX}>
      {children}
    </DocsShell>
  );
}
