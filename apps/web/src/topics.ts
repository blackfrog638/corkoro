import {
  digestJson,
  type ContentBundle,
} from "../../../packages/content-contract/src/bundle.js";
import { escapeHtml as e } from "./render.js";

type Doc = ContentBundle["manifest"]["documents"][number];
export function topics(documents: Doc[], local: (route: string) => string) {
  const links = new Map<Doc, string[]>();
  const indexes = [];
  for (const [kind, title] of [
    ["categories", "分类"],
    ["tags", "标签"],
  ] as const) {
    const slug = "topics/" + kind;
    const route = "/" + slug + "/";
    const groups = new Map<string, Doc[]>();
    const anchor = (label: string) => "term-" + digestJson(label).slice(-64);
    for (const doc of documents) {
      const t = doc.taxonomy;
      const labels =
        kind === "tags" ? (t?.tags ?? []) : t?.category ? [t.category] : [];
      for (const label of labels) {
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label)!.push(doc);
        if (!links.has(doc)) links.set(doc, []);
        links
          .get(doc)!
          .push(
            `<a href="${e(local(route))}#${anchor(label)}">${kind === "tags" ? "#" : "分类 · "}${e(label)}</a>`,
          );
      }
    }
    if (!groups.size) continue;
    const menu = [],
      sections = [];
    for (const [label, docs] of groups) {
      const id = anchor(label);
      const name = `${e(label)}（${docs.length} 篇）`;
      menu.push(`<a href="#${id}">${name}</a>`);
      sections.push(
        `<section class="topic-group" id="${id}"><h2>${name}</h2><ul>${docs.map((doc) => `<li><a href="${e(local(doc.route))}">${e(doc.title)}</a></li>`).join("")}</ul></section>`,
      );
    }
    indexes.push({
      title,
      slug,
      route,
      body: `<div class="reading"><h1>${title}</h1><div class="topic-links">${menu.join("")}</div>${sections.join("")}</div>`,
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
