import {
  digestJson,
  type ContentBundle,
} from "../../../packages/content-contract/src/bundle.js";
import { escapeHtml as e } from "./render.js";

type Doc = ContentBundle["manifest"]["documents"][number];
type Group = {
  id: string;
  label: string;
  path: string;
  docs: Doc[];
  children: Map<string, Group>;
};
export function topics(
  documents: Doc[],
  local: (route: string) => string,
  categoryMark?: (index: number) => string,
) {
  const links = new Map<Doc, string[]>();
  const indexes = [];
  for (const [kind, title] of [
    ["categories", "分类"],
    ["tags", "标签"],
  ] as const) {
    const slug = "topics/" + kind;
    const route = "/" + slug + "/";
    const groups = new Map<string, Group>();
    for (const doc of documents) {
      const t = doc.taxonomy;
      const paths =
        kind === "tags"
          ? (t?.tags ?? []).map((label) => [label])
          : t?.category
            ? [Array.isArray(t.category) ? t.category : [t.category]]
            : [];
      for (const path of paths) {
        let level = groups;
        const trail = [];
        for (const [i, label] of path.entries()) {
          let group = level.get(label);
          if (!group) {
            const prefix = path.slice(0, i + 1);
            const id =
              "term-" + digestJson(i === 0 ? label : prefix).slice(-64);
            group = {
              id,
              label,
              path: prefix.join(" › "),
              docs: [],
              children: new Map(),
            };
            level.set(label, group);
          }
          group.docs.push(doc);
          level = group.children;
          trail.push(
            `<a href="${e(local(route))}#${group.id}">${kind === "tags" ? "#" : ""}${e(label)}</a>`,
          );
        }
        if (!links.has(doc)) links.set(doc, []);
        links
          .get(doc)!
          .push(
            kind === "tags"
              ? trail.join("")
              : `<span class="category-path">${trail.join(" › ")}</span>`,
          );
      }
    }
    if (!groups.size) continue;
    const sections: string[] = [];
    function list(docs: Doc[]) {
      const sorted = [...docs].sort((a, b) =>
        (b.details?.date ?? "").localeCompare(a.details?.date ?? ""),
      );
      return `<ul>${sorted
        .map((doc) => {
          const date = doc.details?.date;
          return `<li><a href="${e(local(doc.route))}">${e(doc.title)}</a>${date ? `<time datetime="${e(date)}">${e(date)}</time>` : ""}</li>`;
        })
        .join("")}</ul>`;
    }
    function menu(level: Map<string, Group>): string {
      const items: string[] = [];
      const entries = [...level.values()];
      if (kind === "tags")
        entries.sort((a, b) => b.docs.length - a.docs.length);
      for (const { label, path, docs, id, children } of entries) {
        const name = `${e(path)}（${docs.length} 篇）`;
        const mark =
          kind === "categories" && level === groups
            ? (categoryMark?.(items.length) ?? "")
            : "";
        const link = `<a href="#${id}" aria-label="${name}">${mark}${e(label)}<span>${docs.length}</span></a>`;
        sections.push(
          `<section class="topic-group" id="${id}"><div class="topic-heading"><h2>${name}</h2><a href="#topics">返回${title} ↑</a></div>${list(docs)}</section>`,
        );
        items.push(
          kind === "tags"
            ? link
            : `<li>${link}${children.size ? menu(children) : ""}</li>`,
        );
      }
      return kind === "tags"
        ? items.join("")
        : `<ul class="category-tree">${items.join("")}</ul>`;
    }
    const navigation = menu(groups);
    const all = [...new Set([...groups.values()].flatMap((g) => g.docs))];
    indexes.push({
      title,
      slug,
      route,
      body: `<div class="reading topic-index" id="topics"><h1>${title}</h1><div class="topic-links">${navigation}</div>${sections.join("")}<section class="topic-group topic-all"><h2>${kind === "tags" ? "带标签的文章" : "已分类文章"}（${all.length} 篇）</h2>${list(all)}</section></div>`,
    });
  }
  return {
    indexes,
    badges: (doc: Doc) =>
      links.has(doc)
        ? `<div class="topic-links">${links.get(doc)!.join("")}</div>`
        : "",
  };
}
