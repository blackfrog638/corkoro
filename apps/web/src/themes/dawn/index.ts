import { escapeHtml as e } from "../../render.js";
import { listings } from "../../theme-parts.js";
import type { ThemeLayout } from "../../theme-api.js";
import { sky } from "./sky.js";
import { startSky } from "./client.js";
import { startTagCloud } from "./tag-cloud.js";
import { categoryMark } from "./category-mark.js";
import { imageViewer } from "./image-viewer.js";

export default {
  subscriptionDialog: true,
  listOnlySummary: true,
  categoryMark,
  header: ({ colorMode, palette }, route) => {
    const cloud =
      route === "/topics/tags/"
        ? `<script>document.addEventListener("DOMContentLoaded", ${startTagCloud.toString()})</script>`
        : "";
    return `<div class="dawn-tools" data-palette="${e(palette)}">${sky}<script>(${startSky.toString()})(${JSON.stringify(colorMode)})</script></div>${cloud}`;
  },
  home: (view) =>
    `<div class="masthead"><h1>${e(view.title)}</h1><p>${e(view.settings.homeLabel)}</p></div>${listings(view)}`,
  document: (doc) =>
    `<div class="reading"><article class="prose" data-content-id="${e(doc.id)}">${doc.contentHtml}</article>${doc.topicsHtml}<a class="back-link" href="${e(doc.homeUrl)}">← 返回首页</a>${doc.commentsHtml}</div>${doc.contentHtml.includes("<img ") ? imageViewer : ""}`,
} satisfies ThemeLayout;
