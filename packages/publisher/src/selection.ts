import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { isMap, isScalar, parseDocument } from "yaml";
import {
  isExcludedName,
  sourceSchema,
  slugSchema,
  routeKey,
  siteSources,
  type Config,
} from "../../content-contract/src/index.js";
import { cancelled, Failure } from "./errors.js";
import { canonical, forbidden, readStable, regularSource } from "./files.js";

function selected(
  bytes: Buffer,
  field: string,
  source: string,
  slugField: string | undefined,
  slugs: Map<string, string>,
) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (!/^---\r?\n/.test(text)) return false;
  const match = /^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m.exec(text);
  if (!match)
    throw new Failure(
      "UNSUPPORTED_SYNTAX",
      3,
      source + " 的属性区缺少结束标记。",
    );
  const doc = parseDocument(match[1]!, { uniqueKeys: true });
  if (doc.errors.length || (doc.contents && !isMap(doc.contents)))
    throw new Failure(
      "UNSUPPORTED_SYNTAX",
      3,
      source + " 的 YAML 属性格式无效。",
    );
  const node = doc.get(field, true);
  if (node === undefined) return false;
  if (!isScalar(node) || node.tag || typeof node.value !== "boolean")
    throw new Failure(
      "UNSUPPORTED_SYNTAX",
      3,
      source + " 的「" + field + "」须为布尔值 true 或 false。",
    );
  if (node.value && slugField) {
    const slug = doc.get(slugField, true);
    if (
      slug &&
      !(isScalar(slug) && (slug.value === null || slug.value === ""))
    ) {
      if (
        !isScalar(slug) ||
        slug.tag ||
        !slugSchema.safeParse(slug.value).success
      )
        throw new Failure(
          "UNSUPPORTED_SYNTAX",
          3,
          source + " 的网址后缀无效。",
        );
      slugs.set(source, String(slug.value));
    }
  }
  return node.value;
}

// Called only by the explicit, version-checked content transaction.
export async function syncSelection(
  config: Config,
  filename: string,
  expectedRoot: string,
  field: string,
  signal?: AbortSignal,
) {
  const base = path.dirname(filename);
  const root = await fs.realpath(path.resolve(base, config.source.root));
  if (root !== expectedRoot || forbidden(root))
    throw new Failure("PATH_OUT_OF_SCOPE", 3, "选文目录已变化。");
  const excluded = new Set([
    filename,
    ...(await Promise.all(
      siteSources(config.site).map((p) =>
        canonical(path.resolve(base, p.source)),
      ),
    )),
  ]);
  const sources: string[] = [];
  const slugs = new Map<string, string>();
  const wanted = new Set<string>();
  async function walk(dir: string) {
    for (const file of await fs.readdir(dir, { withFileTypes: true })) {
      cancelled(signal);
      if (
        file.name.startsWith(".") ||
        isExcludedName(file.name) ||
        file.isSymbolicLink()
      )
        continue;
      const full = path.join(dir, file.name);
      if (file.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!file.isFile() || !file.name.endsWith(".md") || excluded.has(full))
        continue;
      const source = path.relative(root, full).split(path.sep).join("/");
      if (
        !sourceSchema.safeParse(source).success ||
        (await regularSource(full, root)) !== full ||
        (await fs.stat(full)).nlink !== 1
      )
        throw new Failure(
          "PATH_OUT_OF_SCOPE",
          3,
          source + " 不是可安全选入的普通笔记。",
        );
      sources.push(source);
      try {
        if (
          selected(
            await readStable(full),
            field,
            source,
            config.site.taxonomy?.slug,
            slugs,
          )
        )
          wanted.add(source);
      } catch (error) {
        if (error instanceof Failure) throw error;
        throw new Failure("IO_ERROR", 4, "无法读取笔记 " + source);
      }
    }
  }
  await walk(root);
  sources.sort();
  const entries = config.publication.entries;
  const available = new Set(sources);
  const missing = entries.find((e) => !available.has(e.source));
  const registered = new Set(entries.map((e) => e.source));
  if (missing && [...wanted].some((source) => !registered.has(source)))
    throw new Failure(
      "ENTRY_CONFLICT",
      3,
      missing.source +
        " 不在选文目录中。如已改名，请先更新清单 source，保留 ID 和网址。确认已删除的条目可从配置中移除。",
    );
  let changed = false;
  for (const entry of entries) {
    const publish = wanted.delete(entry.source);
    if (entry.publish !== publish) {
      entry.publish = publish;
      changed = true;
    }
  }
  const used = new Set(
    [
      "/friends/",
      "/search/",
      ...config.site.pages.map((p) => p.route),
      ...entries.map((e) => "/" + e.slug + "/"),
    ].map(routeKey),
  );
  for (const [source, slug] of slugs) {
    const existing = entries.find((e) => e.source === source);
    if (existing?.slug === slug) continue;
    const key = routeKey("/" + slug + "/");
    if (
      used.has(key) &&
      (!existing || routeKey("/" + existing.slug + "/") !== key)
    )
      throw new Failure("DUPLICATE_ROUTE", 3, source + " 的网址后缀已占用。");
    used.add(key);
    if (existing) {
      existing.slug = slug;
      changed = true;
    }
  }
  for (const source of sources) {
    if (!wanted.has(source)) continue;
    const id = randomUUID();
    const title = path.posix.basename(source, ".md");
    const slug =
      slugs.get(source) ??
      (slugSchema.safeParse(title).success &&
      !used.has(routeKey("/" + title + "/"))
        ? title
        : id);
    used.add(routeKey("/" + slug + "/"));
    entries.push({ source, id, slug, publish: true });
    changed = true;
  }
  return { sources, entries, changed };
}
