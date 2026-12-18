import type { ContentBundle } from "../../../packages/content-contract/src/bundle.js";
import { contentRenderer, escapeHtml, excerpt } from "./render.js";

export const rssRoute = "/feed/rss.xml";

// XML 1.0 has a smaller character repertoire than JSON.
const xml = (value: string) =>
  escapeHtml(
    value.replace(
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
      "\ufffd",
    ),
  );

export function renderRss(bundle: ContentBundle): string | undefined {
  const { site, documents } = bundle.manifest;
  if (!site.address) return;
  const { origin } = site.address;
  const { local } = contentRenderer(bundle);
  const bodies = new Map(bundle.documents.map((d) => [d.id, d.body]));
  const items = documents
    .filter((document) => document.kind === "article")
    .map((article) => {
      const { date, summary } = article.details ?? {};
      const description = summary ?? excerpt(bodies.get(article.id)!);
      // RSS readers interpret description as HTML inside XML.
      const abstract = description
        ? `<description>${xml(escapeHtml(description))}</description>`
        : "";
      const published = date
        ? `<pubDate>${new Date(date).toUTCString()}</pubDate>`
        : "";
      return `<item><title>${xml(article.title)}</title><link>${xml(origin + local(article.route))}</link><guid isPermaLink="false">${xml(article.id)}</guid>${published}${abstract}</item>`;
    });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel>',
    `<title>${xml(site.title)}</title><link>${xml(origin + local("/"))}</link><description>${xml(site.title)}的文章</description>`,
    ...items,
    "</channel></rss>",
    "",
  ].join("\n");
}
