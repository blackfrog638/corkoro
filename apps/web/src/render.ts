import katex from "katex";
import Prism from "prismjs";
import { createRequire } from "node:module";
import type {
  ContentBundle,
  ContentNode,
  ContentTarget,
} from "../../../packages/content-contract/src/bundle.js";

const htmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => htmlEntities[c]!);

export function plainText(node: ContentNode): string {
  if ("value" in node) return node.value;
  if ("children" in node) return node.children.map(plainText).join("");
  return node.type === "image" ? node.alt : " ";
}

export function excerpt(body: ContentNode) {
  const paragraph =
    "children" in body &&
    body.children.find(
      (n) =>
        n.type === "paragraph" &&
        n.children.some((x) => x.type !== "image" && plainText(x).trim()),
    );
  if (!paragraph) return "";
  const chars = Array.from(plainText(paragraph).replace(/\s+/g, " ").trim());
  return chars.slice(0, 140).join("") + (chars.length > 140 ? "…" : "");
}

// The title and cover belong to the article header. Only collapse a repeated
// plain title immediately following it or a standalone cover at either edge.
export function documentParts(
  doc: ContentBundle["manifest"]["documents"][number],
  body: ContentNode,
) {
  if (body.type !== "root") throw new Error("Invalid document root");
  const nodes = [...body.children];
  const index = nodes.findIndex(
    (n) => n.type === "heading" && n.depth === 1 && plainText(n).trim(),
  );
  const heading = index < 0 ? undefined : nodes.splice(index, 1)[0];
  const next = nodes[0];
  if (
    index === 0 &&
    heading &&
    next?.type === "heading" &&
    next.depth === 1 &&
    next.children.every((n) => n.type === "text")
  ) {
    const title = plainText(heading).trim();
    const repeated = plainText(next).trim();
    if (
      repeated &&
      (repeated === title || repeated === title.replace(/^【[^】]+】\s*/, ""))
    )
      nodes.shift();
  }
  const cover = doc.details?.cover;
  function usesCover(n: ContentNode): boolean {
    if (n.type === "image")
      return n.target.kind === "asset" && n.target.id === cover;
    return "children" in n && n.children.some(usesCover);
  }
  const standaloneCover = (n?: ContentNode) =>
    n?.type === "paragraph" &&
    n.children.length === 1 &&
    n.children[0]?.type === "image" &&
    !n.children[0].title &&
    usesCover(n);
  if (cover) {
    if (standaloneCover(nodes[0])) nodes.shift();
    if (standaloneCover(nodes.at(-1))) nodes.pop();
  }
  // An illustration placed in the middle of an explanation stays there.
  const showCover = Boolean(cover && !nodes.some(usesCover));
  const shift = nodes.some((n) => n.type === "heading" && n.depth === 1)
    ? 1
    : 0;
  const section = (n: ContentNode): ContentNode => {
    if (n.type === "heading")
      return { ...n, depth: Math.min(6, Math.max(2, n.depth + shift)) };
    if ("children" in n && ["blockquote", "list", "listItem"].includes(n.type))
      return { ...n, children: n.children.map(section) };
    return n;
  };
  const title: ContentNode =
    heading && !doc.details?.title
      ? heading
      : {
          type: "heading",
          depth: 1,
          children: [{ type: "text", value: doc.title }],
        };
  return {
    title,
    showCover,
    content: { ...body, children: nodes.map(section) },
  };
}

function formula(tex: string, source: string, block: boolean) {
  // Keep the original spelling for copying and for expressions KaTeX cannot parse.
  try {
    const math = katex.renderToString(tex, {
      displayMode: block,
      output: "mathml",
      trust: false,
      maxSize: 32,
      maxExpand: 1000,
      strict: "ignore",
      throwOnError: true,
    });
    const tag = block ? "div" : "span";
    return `<${tag} class="math${block ? " math-scroll" : ""}" data-tex="${escapeHtml(source)}">${math}</${tag}>`;
  } catch {
    const literal = `<code class="math-source">${escapeHtml(source)}</code>`;
    return block ? `<pre>${literal}</pre>` : literal;
  }
}

// Only bundled grammars may run. The fence label is never used as a module path.
const languages = new Set([
  "bash",
  "c",
  "cpp",
  "css",
  "diff",
  "html",
  "javascript",
  "json",
  "python",
  "typescript",
]);
const aliases = new Map([
  ["sh", "bash"],
  ["shell", "bash"],
  ["c++", "cpp"],
  ["js", "javascript"],
  ["ts", "typescript"],
  ["py", "python"],
]);
const loadGrammars = createRequire(import.meta.url)("prismjs/components/") as (
  langs: string[],
) => void;
loadGrammars(["bash", "c", "cpp", "diff", "json", "python", "typescript"]);

function highlight(value: string, lang: string | null) {
  const label = lang?.toLowerCase() ?? "";
  const language = aliases.get(label) ?? label;
  if (!languages.has(language) || value.length > 50_000)
    return escapeHtml(value);
  function token(t: Prism.TokenStream): string {
    if (typeof t === "string") return escapeHtml(t);
    if (Array.isArray(t)) return t.map(token).join("");
    return `<span class="token ${escapeHtml(t.type)}">${token(t.content)}</span>`;
  }
  try {
    return token(Prism.tokenize(value, Prism.languages[language]!));
  } catch {
    return escapeHtml(value);
  }
}

export function contentRenderer(bundle: ContentBundle, search = false) {
  const base = bundle.manifest.site.address?.base ?? "/";
  const routes = new Map(bundle.manifest.documents.map((d) => [d.id, d.route]));
  const local = (route: string) =>
    base +
    route
      .slice(1)
      .split("/")
      .map((segment) =>
        encodeURIComponent(decodeURIComponent(segment).normalize("NFC")),
      )
      .join("/");
  const target = (t: ContentTarget): string => {
    if (t.kind === "external") return t.url;
    if (t.kind === "asset") return local(`/assets/${t.id}`);
    const route = routes.get(t.id);
    if (!route) throw new Error("Missing document route");
    return local(route);
  };
  function render(n: ContentNode): string {
    const children = () =>
      "children" in n ? n.children.map(render).join("") : "";
    const tag = (name: string, attrs = "") =>
      `<${name}${attrs}>${children()}</${name}>`;
    switch (n.type) {
      case "root":
        return children();
      case "text":
        return escapeHtml(n.value);
      case "inlineCode":
        return `<code>${escapeHtml(n.value)}</code>`;
      case "inlineMath":
      case "math":
        return search
          ? escapeHtml(n.value)
          : formula(n.tex, n.value, n.type === "math");
      case "code":
        return `<pre><code${n.lang ? ` class="language-${escapeHtml(n.lang)}"` : ""}>${search ? escapeHtml(n.value) : highlight(n.value, n.lang)}</code></pre>`;
      case "paragraph":
        if (
          !search &&
          n.children.length === 1 &&
          n.children[0]?.type === "inlineMath"
        ) {
          const math = n.children[0];
          return formula(math.tex, math.value, true);
        }
        return tag("p");
      case "heading":
        return tag(`h${n.depth}`);
      case "blockquote":
        return tag("blockquote");
      case "emphasis":
        return tag("em");
      case "strong":
        return tag("strong");
      case "delete":
        return tag("del");
      case "table": {
        const rows = n.children.map((row, i) => {
          if (row.type !== "tableRow") throw new Error("Invalid table row");
          const cell = i === 0 ? "th" : "td";
          const cells = Array.from(
            { length: Math.max(n.align.length, row.children.length) },
            (_, j) => {
              const align = n.align[j];
              const attrs =
                (i === 0 ? ' scope="col"' : "") +
                (align ? ` class="align-${align}"` : "");
              return `<${cell}${attrs}>${row.children[j] ? render(row.children[j]) : ""}</${cell}>`;
            },
          );
          return `<tr>${cells.join("")}</tr>`;
        });
        return `<div class="table-scroll" role="region" aria-label="表格" tabindex="0"><table><thead>${rows[0]}</thead><tbody>${rows.slice(1).join("")}</tbody></table></div>`;
      }
      case "tableRow":
      case "tableCell":
        return children();
      case "list":
        return tag(
          n.ordered ? "ol" : "ul",
          n.ordered && n.start !== null ? ` start="${n.start}"` : "",
        );
      case "listItem":
        return tag("li");
      case "break":
        return "<br>";
      case "thematicBreak":
        return "<hr>";
      case "link":
        return tag(
          "a",
          ` href="${escapeHtml(target(n.target))}"${n.title === null ? "" : ` title="${escapeHtml(n.title)}"`}`,
        );
      case "image":
        return `<img src="${escapeHtml(target(n.target))}" alt="${escapeHtml(n.alt)}"${n.title === null ? "" : ` title="${escapeHtml(n.title)}"`} loading="lazy">`;
    }
  }
  return { render, local };
}
