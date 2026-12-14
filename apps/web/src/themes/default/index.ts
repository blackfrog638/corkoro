import { escapeHtml as e } from "../../render.js";
import { listings, reading } from "../../theme-parts.js";
import type { ThemeLayout } from "../../theme-api.js";

export default {
  home: (view) =>
    `<div class="home-heading"><p class="eyebrow">${e(view.settings.homeLabel)}</p><h1>${e(view.title)}</h1></div>${listings(view)}`,
  document: reading,
} satisfies ThemeLayout;
