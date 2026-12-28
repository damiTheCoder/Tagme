"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";

type TokenKind =
  | "plain"
  | "comment"
  | "string"
  | "key"
  | "keyword"
  | "number"
  | "literal"
  | "function"
  | "punctuation"
  | "flag"
  | "url"
  | "command"
  | "header"
  | "method";

type Token = { text: string; kind: TokenKind };

const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: "text-zinc-800 dark:text-zinc-200",
  comment: "italic text-zinc-400 dark:text-zinc-500",
  string: "text-emerald-700 dark:text-emerald-300",
  key: "text-sky-700 dark:text-sky-300",
  keyword: "text-violet-700 dark:text-violet-300",
  number: "text-amber-700 dark:text-amber-300",
  literal: "text-rose-700 dark:text-rose-300",
  function: "text-blue-700 dark:text-blue-300",
  punctuation: "text-zinc-500 dark:text-zinc-400",
  flag: "text-fuchsia-700 dark:text-fuchsia-300",
  url: "text-sky-700 underline decoration-sky-300 underline-offset-2 dark:text-sky-300 dark:decoration-sky-700",
  command: "font-medium text-blue-700 dark:text-blue-300",
  header: "text-sky-700 dark:text-sky-300",
  method: "font-semibold text-violet-700 dark:text-violet-300",
};

const LANGUAGE_LABEL: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TSX",
  js: "JavaScript",
  jsx: "JSX",
  javascript: "JavaScript",
  typescript: "TypeScript",
  json: "JSON",
  bash: "Bash",
  sh: "Shell",
  shell: "Shell",
  curl: "cURL",
  http: "HTTP",
  text: "Text",
  plaintext: "Text",
  txt: "Text",
  env: "Env",
  sql: "SQL",
  yaml: "YAML",
  yml: "YAML",
};

const JS_KEYWORDS = new Set([
  "const",
  "let",
  "var",
  "function",
  "return",
  "if",
  "else",
  "for",
  "while",
  "do",
  "import",
  "export",
  "from",
  "default",
  "async",
  "await",
  "new",
  "class",
  "extends",
  "implements",
  "interface",
  "type",
  "enum",
  "in",
  "of",
  "throw",
  "try",
  "catch",
  "finally",
  "switch",
  "case",
  "break",
  "continue",
  "typeof",
  "instanceof",
  "as",
  "void",
  "yield",
  "static",
  "public",
  "private",
  "protected",
  "readonly",
  "declare",
  "namespace",
  "satisfies",
  "keyof",
  "infer",
  "never",
  "unknown",
  "any",
  "string",
  "number",
  "boolean",
  "object",
  "Promise",
  "Record",
  "Array",
]);

const JS_LITERALS = new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]);

function tokenizeJson(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const push = (text: string, kind: TokenKind = "plain") => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += text;
    else tokens.push({ text, kind });
  };

  while (i < code.length) {
    const ch = code[i];
    if (ch === '"') {
      let j = i + 1;
      let escaped = false;
      while (j < code.length) {
        const c = code[j];
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') {
          j++;
          break;
        }
        j++;
      }
      const stringValue = code.slice(i, j);
      let k = j;
      while (k < code.length && /\s/.test(code[k])) k++;
      push(stringValue, code[k] === ":" ? "key" : "string");
      i = j;
      continue;
    }
    if (/[-\d]/.test(ch)) {
      const match = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(code.slice(i));
      if (match) {
        push(match[0], "number");
        i += match[0].length;
        continue;
      }
    }
    if (code.startsWith("true", i) || code.startsWith("false", i) || code.startsWith("null", i)) {
      const literal = /^(true|false|null)/.exec(code.slice(i))?.[0];
      if (literal) {
        push(literal, "literal");
        i += literal.length;
        continue;
      }
    }
    if ("{}[],:".includes(ch)) {
      push(ch, "punctuation");
      i++;
      continue;
    }
    push(ch, "plain");
    i++;
  }
  return tokens;
}

function tokenizeJs(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  const push = (text: string, kind: TokenKind = "plain") => {
    if (!text) return;
    const last = tokens[tokens.length - 1];
    if (last && last.kind === kind) last.text += text;
    else tokens.push({ text, kind });
  };

  while (i < code.length) {
    const ch = code[i];

    // Comments
    if (ch === "/" && code[i + 1] === "/") {
      const end = code.indexOf("\n", i);
      const stop = end === -1 ? code.length : end;
      push(code.slice(i, stop), "comment");
      i = stop;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      const stop = end === -1 ? code.length : end + 2;
      push(code.slice(i, stop), "comment");
      i = stop;
      continue;
    }

    // Strings and template literals
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      let escaped = false;
      while (j < code.length) {
        const c = code[j];
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === ch) {
          j++;
          break;
        }
        j++;
      }
      push(code.slice(i, j), "string");
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && !/[A-Za-z_$]/.test(code[i - 1] ?? "")) {
      const match = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(code.slice(i));
      if (match) {
        push(match[0], "number");
        i += match[0].length;
        continue;
      }
    }

    // Identifiers
    if (/[A-Za-z_$]/.test(ch)) {
      const match = /^[A-Za-z_$][\w$]*/.exec(code.slice(i))!;
      const word = match[0];
      let j = i + word.length;
      let k = j;
      while (k < code.length && code[k] === " ") k++;
      if (JS_KEYWORDS.has(word)) push(word, "keyword");
      else if (JS_LITERALS.has(word)) push(word, "literal");
      else if (code[k] === "(") push(word, "function");
      else push(word, "plain");
      i = j;
      continue;
    }

    // Punctuation
    if ("{}()[];,.:".includes(ch)) {
      push(ch, "punctuation");
      i++;
      continue;
    }

    push(ch, "plain");
    i++;
  }
  return tokens;
}

function tokenizeShell(code: string): Token[] {
  const tokens: Token[] = [];
  const pattern =
    /(#[^\n]*)|('(?:\\'|[^'])*'|"(?:\\"|[^"])*")|(\bhttps?:\/\/[^\s'"`]+)|\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|(^[ \t]*[A-Za-z][A-Za-z0-9-]*(?=:[ \t]))|(--?[A-Za-z][\w-]*)|(^[ \t]*(?:curl|npm|npx|node|git|export|echo|cd|yarn|pnpm|supabase|vercel)\b)|\b(true|false|null)\b/mg;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(code)) !== null) {
    if (match.index > lastIndex) {
      const chunk = code.slice(lastIndex, match.index);
      const last = tokens[tokens.length - 1];
      if (last && last.kind === "plain") last.text += chunk;
      else tokens.push({ text: chunk, kind: "plain" });
    }
    const kind: TokenKind = match[1]
      ? "comment"
      : match[2]
        ? "string"
        : match[3]
          ? "url"
          : match[4]
            ? "method"
            : match[5]
              ? "header"
              : match[6]
                ? "flag"
                : match[7]
                  ? "command"
                  : "literal";
    tokens.push({ text: match[0], kind });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < code.length) {
    const tail = code.slice(lastIndex);
    const last = tokens[tokens.length - 1];
    if (last && last.kind === "plain") last.text += tail;
    else tokens.push({ text: tail, kind: "plain" });
  }
  return tokens;
}

function tokenizePlain(code: string): Token[] {
  return [{ text: code, kind: "plain" }];
}

function tokenize(code: string, language: string): Token[] {
  const lang = language.toLowerCase();
  if (lang === "json") return tokenizeJson(code);
  if (["ts", "tsx", "js", "jsx", "javascript", "typescript", "sql", "yaml", "yml", "env"].includes(lang)) {
    return tokenizeJs(code);
  }
  if (["bash", "sh", "shell", "curl", "http"].includes(lang)) return tokenizeShell(code);
  return tokenizePlain(code);
}

function renderTokens(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index) => (
    <span key={index} className={TOKEN_CLASS[token.kind]}>
      {token.text}
    </span>
  ));
}

export function CodeBlock({ code, language = "text" }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const cleanCode = useMemo(() => code.replace(/\n$/, ""), [code]);
  const tokens = useMemo(() => tokenize(cleanCode, language), [cleanCode, language]);
  const label = LANGUAGE_LABEL[language.toLowerCase()] ?? language.toUpperCase();

  async function copy() {
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be unavailable in insecure contexts; fail quietly.
    }
  }

  return (
    <div className="my-5 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/70">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-100/70 px-3 py-1.5 dark:border-zinc-800 dark:bg-zinc-900">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {label}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Code copied" : "Copy code"}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {copied ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-6">
        <code className="font-mono">{renderTokens(tokens)}</code>
      </pre>
    </div>
  );
}
