import type { ComponentPropsWithoutRef, ReactNode } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  CircleCheck,
  Info,
  Lightbulb,
  ShieldAlert,
} from "lucide-react";
import { CodeBlock } from "./code-block";
import { slugifyHeading } from "@/lib/docs/utils";

function textFromChildren(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") {
    return String(children);
  }
  if (Array.isArray(children)) return children.map(textFromChildren).join("");
  if (children && typeof children === "object" && "props" in children) {
    const props = (children as { props?: { children?: ReactNode } }).props;
    return textFromChildren(props?.children);
  }
  return "";
}

type AnchorProps = ComponentPropsWithoutRef<"a">;

function MarkdownLink({ href = "", children, ...rest }: AnchorProps) {
  const isHash = href.startsWith("#");
  const isInternal = href.startsWith("/") && !href.startsWith("//");
  const className =
    "font-medium text-[#0866FF] underline-offset-4 transition-colors hover:underline dark:text-[#6EA8FF]";

  if (isHash) {
    return (
      <a href={href} className={className} {...rest}>
        {children}
      </a>
    );
  }
  if (isInternal) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={className} target="_blank" rel="noreferrer" {...rest}>
      {children}
    </a>
  );
}

const markdownComponents = {
  h2({
    children,
    ...rest
  }: ComponentPropsWithoutRef<"h2">) {
    const id = slugifyHeading(textFromChildren(children));
    return (
      <h2
        id={id}
        className="group mt-10 scroll-mt-24 border-b border-zinc-100 pb-2 text-[22px] font-semibold tracking-tight text-zinc-900 first:mt-0 dark:border-zinc-800 dark:text-zinc-100"
        {...rest}
      >
        {children}
      </h2>
    );
  },
  h3({ children, ...rest }: ComponentPropsWithoutRef<"h3">) {
    const id = slugifyHeading(textFromChildren(children));
    return (
      <h3
        id={id}
        className="mt-8 scroll-mt-24 text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
        {...rest}
      >
        {children}
      </h3>
    );
  },
  h4({ children, ...rest }: ComponentPropsWithoutRef<"h4">) {
    return (
      <h4
        className="mt-6 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100"
        {...rest}
      >
        {children}
      </h4>
    );
  },
  p({ children, ...rest }: ComponentPropsWithoutRef<"p">) {
    return (
      <p
        className="my-4 text-[15px] leading-7 text-zinc-700 dark:text-zinc-300"
        {...rest}
      >
        {children}
      </p>
    );
  },
  a({ children, ...rest }: AnchorProps) {
    return <MarkdownLink {...rest}>{children}</MarkdownLink>;
  },
  ul({ children, ...rest }: ComponentPropsWithoutRef<"ul">) {
    return (
      <ul
        className="my-4 list-disc space-y-1.5 pl-6 marker:text-zinc-400 dark:marker:text-zinc-600 [&_ul]:my-1.5 [&_ul]:list-[circle]"
        {...rest}
      >
        {children}
      </ul>
    );
  },
  ol({ children, ...rest }: ComponentPropsWithoutRef<"ol">) {
    return (
      <ol
        className="my-4 list-decimal space-y-2 pl-6 marker:font-medium marker:text-zinc-400 dark:marker:text-zinc-500"
        {...rest}
      >
        {children}
      </ol>
    );
  },
  li({ children, ...rest }: ComponentPropsWithoutRef<"li">) {
    return (
      <li
        className="pl-1 text-[15px] leading-7 text-zinc-700 dark:text-zinc-300 [&>p]:my-1 [&>ol]:my-2 [&>ul]:my-2"
        {...rest}
      >
        {children}
      </li>
    );
  },
  strong({ children, ...rest }: ComponentPropsWithoutRef<"strong">) {
    return (
      <strong className="font-semibold text-zinc-900 dark:text-zinc-100" {...rest}>
        {children}
      </strong>
    );
  },
  em({ children, ...rest }: ComponentPropsWithoutRef<"em">) {
    return (
      <em className="italic text-zinc-700 dark:text-zinc-300" {...rest}>
        {children}
      </em>
    );
  },
  blockquote({ children, ...rest }: ComponentPropsWithoutRef<"blockquote">) {
    return (
      <blockquote
        className="my-5 border-l-2 border-zinc-300 pl-4 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400 [&>p]:my-2"
        {...rest}
      >
        {children}
      </blockquote>
    );
  },
  hr({ ...rest }: ComponentPropsWithoutRef<"hr">) {
    return <hr className="my-8 border-zinc-200 dark:border-zinc-800" {...rest} />;
  },
  table({ children, ...rest }: ComponentPropsWithoutRef<"table">) {
    return (
      <div className="my-5 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full border-collapse text-left text-sm" {...rest}>
          {children}
        </table>
      </div>
    );
  },
  thead({ children, ...rest }: ComponentPropsWithoutRef<"thead">) {
    return (
      <thead
        className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400"
        {...rest}
      >
        {children}
      </thead>
    );
  },
  tbody({ children, ...rest }: ComponentPropsWithoutRef<"tbody">) {
    return (
      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800" {...rest}>
        {children}
      </tbody>
    );
  },
  tr({ children, ...rest }: ComponentPropsWithoutRef<"tr">) {
    return (
      <tr
        className="align-top transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40"
        {...rest}
      >
        {children}
      </tr>
    );
  },
  th({ children, ...rest }: ComponentPropsWithoutRef<"th">) {
    return (
      <th className="whitespace-nowrap px-4 py-2.5 font-semibold" {...rest}>
        {children}
      </th>
    );
  },
  td({ children, ...rest }: ComponentPropsWithoutRef<"td">) {
    return (
      <td
        className="px-4 py-3 text-[14px] leading-6 text-zinc-700 dark:text-zinc-300"
        {...rest}
      >
        {children}
      </td>
    );
  },
  pre({ children }: { children?: ReactNode }) {
    const child = Array.isArray(children) ? children[0] : children;
    const childProps =
      child && typeof child === "object" && "props" in child
        ? ((child as { props?: { className?: string; children?: ReactNode } }).props ?? {})
        : {};
    const className = childProps.className ?? "";
    const match = /language-([\w-]+)/.exec(className);
    const language = match?.[1] ?? "text";
    const raw = textFromChildren(childProps.children ?? children).replace(/\n$/, "");
    return <CodeBlock code={raw} language={language} />;
  },
  code({
    children,
    className,
    ...rest
  }: ComponentPropsWithoutRef<"code">) {
    if (typeof className === "string" && className.includes("language-")) {
      return (
        <code className={className} {...rest}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.85em] text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
        {...rest}
      >
        {children}
      </code>
    );
  },
};

export function MarkdownBlock({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
      {content}
    </ReactMarkdown>
  );
}

type CalloutType = "info" | "warning" | "note" | "success" | "danger";

const CALLOUT_STYLES: Record<
  CalloutType,
  { wrap: string; title: string; icon: ReactNode; defaultTitle: string }
> = {
  info: {
    wrap: "border-blue-200 bg-blue-50/60 dark:border-blue-900/70 dark:bg-blue-950/25",
    title: "text-blue-900 dark:text-blue-200",
    icon: <Info size={16} className="text-blue-600 dark:text-blue-400" />,
    defaultTitle: "Good to know",
  },
  warning: {
    wrap: "border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/25",
    title: "text-amber-900 dark:text-amber-200",
    icon: <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" />,
    defaultTitle: "Important",
  },
  note: {
    wrap: "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/70",
    title: "text-zinc-900 dark:text-zinc-100",
    icon: <Lightbulb size={16} className="text-zinc-500 dark:text-zinc-400" />,
    defaultTitle: "Note",
  },
  success: {
    wrap: "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/25",
    title: "text-emerald-900 dark:text-emerald-200",
    icon: <CircleCheck size={16} className="text-emerald-600 dark:text-emerald-400" />,
    defaultTitle: "Confirmed",
  },
  danger: {
    wrap: "border-red-200 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/25",
    title: "text-red-900 dark:text-red-200",
    icon: <ShieldAlert size={16} className="text-red-600 dark:text-red-400" />,
    defaultTitle: "Warning",
  },
};

function Callout({
  type,
  title,
  content,
}: {
  type: CalloutType;
  title?: string;
  content: string;
}) {
  const style = CALLOUT_STYLES[type];
  return (
    <div className={`my-6 rounded-lg border px-4 py-3.5 ${style.wrap}`}>
      <div className="flex gap-2.5">
        <span className="mt-0.5 shrink-0">{style.icon}</span>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-semibold ${style.title}`}>
            {title?.trim() || style.defaultTitle}
          </p>
          <div className="mt-1 [&_p]:my-2 [&_p]:text-sm [&_p]:leading-6 [&_ul]:my-2 [&_ul]:text-sm [&_ol]:my-2 [&_ol]:text-sm [&_pre]:my-3">
            <MarkdownBlock content={content} />
          </div>
        </div>
      </div>
    </div>
  );
}

type Block =
  | { kind: "markdown"; content: string }
  | { kind: "callout"; type: CalloutType; title?: string; content: string };

function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  const lines = content.split("\n");
  let buffer: string[] = [];
  let inFence = false;
  let fenceMarker = "";
  let callout: { type: CalloutType; title?: string; lines: string[] } | null = null;

  const flushMarkdown = () => {
    const joined = buffer.join("\n").trim();
    if (joined) blocks.push({ kind: "markdown", content: joined });
    buffer = [];
  };

  for (const line of lines) {
    if (!callout) {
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
        buffer.push(line);
        continue;
      }
      if (!inFence) {
        const open = /^:::(info|warning|note|success|danger)(?:\[(.*)\])?\s*$/.exec(
          line.trim()
        );
        if (open) {
          flushMarkdown();
          callout = {
            type: open[1] as CalloutType,
            title: open[2],
            lines: [],
          };
          continue;
        }
      }
      buffer.push(line);
      continue;
    }

    if (/^:::\s*$/.test(line.trim())) {
      const inner = callout.lines.join("\n").trim();
      blocks.push({
        kind: "callout",
        type: callout.type,
        title: callout.title,
        content: inner,
      });
      callout = null;
      continue;
    }
    callout.lines.push(line);
  }

  if (callout) {
    // Unclosed callout: render its body as normal markdown rather than dropping it.
    buffer.push(...callout.lines);
  }
  flushMarkdown();
  return blocks;
}

export function ArticleBody({ content }: { content: string }) {
  const blocks = parseBlocks(content);
  return (
    <div className="min-w-0">
      {blocks.map((block, index) =>
        block.kind === "callout" ? (
          <Callout
            key={index}
            type={block.type}
            title={block.title}
            content={block.content}
          />
        ) : (
          <MarkdownBlock key={index} content={block.content} />
        )
      )}
    </div>
  );
}
