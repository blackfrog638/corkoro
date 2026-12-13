import { z } from "zod";
import { publicationReceipt } from "../../../packages/content-contract/src/github.js";
import type CorkoroPlugin from "./main.js";
type Settings = CorkoroPlugin["settings"];
type Receipt = z.infer<typeof publicationReceipt>;
const events = z.array(
  z.object({
    scope: z.string(),
    remote: z.string(),
    branch: z.string(),
    commit: z.string(),
    time: z.string(),
    state: z.string(),
  }),
);
function readLog(settings: Settings) {
  try {
    return events.parse(JSON.parse(settings.history));
  } catch {
    return [];
  }
}

export function recentReleases(settings: Settings) {
  return readLog(settings).filter(
    (h) =>
      h.scope === settings.selectionScope &&
      h.remote === settings.remote &&
      h.branch === settings.publishBranch,
  );
}

export function currentReceipt(settings: Settings) {
  try {
    const r = publicationReceipt.parse(JSON.parse(settings.receipt));
    const selection = z
      .tuple([z.string(), z.string(), z.string()])
      .parse(JSON.parse(settings.committedSelection));
    if (
      selection[0] === settings.selectionScope &&
      selection[2] === r.id &&
      settings.remote === r.remote &&
      settings.blogRepository === r.repository &&
      settings.publishBranch === r.branch
    )
      return r;
  } catch {
    /* No usable receipt for this target. */
  }
}

export function matches(settings: Settings, r: Receipt) {
  const current = currentReceipt(settings);
  return (
    current?.commit === r.commit &&
    current.id === r.id &&
    current.output === r.output &&
    current.expected === r.expected &&
    current.remote === r.remote &&
    current.branch === r.branch &&
    current.repository === r.repository
  );
}

export async function recordRelease(
  plugin: CorkoroPlugin,
  r: Receipt,
  state: string,
) {
  const settings = plugin.settings;
  if (!matches(settings, r)) return;
  const event = {
    scope: settings.selectionScope,
    remote: r.remote,
    branch: r.branch,
    commit: r.commit,
    time: new Date().toLocaleString(),
    state,
  };
  const earlier = readLog(settings).filter(
    (h) =>
      h.commit !== r.commit ||
      h.remote !== r.remote ||
      h.branch !== r.branch ||
      h.scope !== settings.selectionScope,
  );
  settings.history = JSON.stringify([event, ...earlier].slice(0, 20));
  if (state === "已推送" || state === "已上线")
    settings.pushedCommit = r.commit;
  if (state === "已在本地提交") settings.pushedCommit = "";
  await plugin.saveData(settings);
}
