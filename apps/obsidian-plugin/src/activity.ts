import type CorkoroPlugin from "./main.js";
import type { syncedSelection } from "../../../packages/content-contract/src/index.js";
import type { z } from "zod";
import path from "node:path";

type Context = Awaited<ReturnType<CorkoroPlugin["selectionContext"]>>;
type Selection = z.infer<typeof syncedSelection>;
type Snapshot = {
  scope: string;
  files: Record<string, number> | null;
  added: string[];
};
export function snapshot(raw: string, scope: string) {
  try {
    const data = JSON.parse(raw) as Snapshot;
    if (
      data?.scope === scope &&
      (data.files === null || typeof data.files === "object") &&
      Array.isArray(data.added)
    )
      return data;
  } catch {}
}
export function activity(
  plugin: CorkoroPlugin,
  ctx: Context,
  selection: Selection,
) {
  const baseline = snapshot(plugin.settings.activity, ctx.scope);
  return selection.entries.map((entry, index) => {
    const vaultPath = path
      .relative(ctx.vault, path.resolve(ctx.root, entry.source))
      .split(path.sep)
      .join("/");
    const file = plugin.app.vault.getFileByPath(vaultPath);
    const mtime = file?.stat.mtime ?? 0;
    const old = baseline?.files?.[entry.id];
    const state = !entry.publish
      ? typeof old === "number"
        ? "待移出"
        : "已停用"
      : !file
        ? "缺少源文件"
        : !baseline?.files
          ? "待构建"
          : typeof old !== "number"
            ? "新选入"
            : old !== mtime
              ? "已编辑"
              : "已构建";
    return {
      entry,
      file,
      mtime,
      rank: baseline?.added.includes(entry.id)
        ? baseline.added.indexOf(entry.id)
        : (baseline?.added.length ?? 0) + selection.entries.length - index,
      state,
      changed: !["已构建", "已停用"].includes(state),
    };
  });
}
export function capture(
  plugin: CorkoroPlugin,
  ctx: Context,
  selection: Selection,
) {
  const files = Object.fromEntries(
    activity(plugin, ctx, selection)
      .filter((r) => r.entry.publish)
      .map((r) => [r.entry.id, r.mtime]),
  );
  const previous = snapshot(plugin.settings.activity, ctx.scope);
  return JSON.stringify({
    scope: ctx.scope,
    files,
    added: previous?.added ?? [],
  });
}
export function trackAdditions(
  plugin: CorkoroPlugin,
  ctx: Context,
  previous: Pick<Selection, "entries">,
  next: Selection,
) {
  const old = snapshot(plugin.settings.activity, ctx.scope);

  const active = new Set(
    previous.entries.filter((e) => e.publish).map((e) => e.id),
  );
  const added = next.entries
    .filter((e) => e.publish && !active.has(e.id))
    .map((e) => e.id);
  if (added.length)
    plugin.settings.activity = JSON.stringify({
      scope: ctx.scope,
      files: old?.files ?? null,
      added: [...new Set([...added, ...(old?.added ?? [])])].slice(0, 100),
    });
  return added.length > 0;
}

export function needsSelectionSync(
  active: boolean,
  slug: string | undefined,
  flag: unknown,
  mappedSlug: unknown,
) {
  if (flag !== undefined && typeof flag !== "boolean") return true;
  return (
    (flag === true) !== active ||
    (active && mappedSlug != null && mappedSlug !== "" && mappedSlug !== slug)
  );
}
