import { desktopRelease } from "../../../packages/content-contract/src/desktop.ts";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadBundle } from "./harness.mjs";
import { activity, capture, trackAdditions } from "../src/activity.ts";
import { commentConnection, secretId } from "../src/comment-credentials.ts";

test("moderation credentials follow the configured origin and profile", () => {
  const preview = "https://preview.example";
  const production = "https://production.example";
  const settings = {
    commentProfile: "preview",
    previewAdminOrigin: preview,
    productionAdminOrigin: production,
  };
  const secrets = new Map([
    [secretId(preview), "preview-token"],
    [secretId(production), "production-token"],
  ]);
  const plugin = {
    settings,
    app: { secretStorage: { getSecret: (id) => secrets.get(id) } },
  };
  const env = {
    CORKORO_ADMIN_ORIGIN: preview,
    CORKORO_ADMIN_TOKEN: "legacy-token",
  };
  const resolve = () => commentConnection(plugin, env);
  assert.deepEqual(resolve(), { origin: preview, token: "preview-token" });
  settings.commentProfile = "production";
  assert.deepEqual(resolve(), {
    origin: production,
    token: "production-token",
  });
  settings.productionAdminOrigin = "https://new.example";
  assert.deepEqual(resolve(), {
    origin: settings.productionAdminOrigin,
    token: undefined,
  });
  settings.commentProfile = "invalid";
  assert.deepEqual(resolve(), { origin: undefined, token: undefined });
  settings.commentProfile = "environment";
  assert.deepEqual(resolve(), { origin: preview, token: "legacy-token" });
});

test("the installed bundle loads without source files or package dependencies", async () => {
  const { Plugin } = await loadBundle();
  assert.equal(typeof Plugin, "function");
});

test("configuration aliases keep article selection inside the canonical Vault", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "corkoro-obsidian-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const vault = path.join(root, "Vault");
  const siteDirectory = path.join(vault, "内容", "网站");
  await mkdir(siteDirectory, { recursive: true });
  const kind = process.platform === "win32" ? "junction" : "dir";
  await symlink(siteDirectory, path.join(vault, "网站入口"), kind);
  await symlink(root, path.join(vault, "外部入口"), kind);
  const config = new URL(
    "../../../tests/fixtures/vault/网站/corkoro.config.json",
    import.meta.url,
  );
  await writeFile(
    path.join(siteDirectory, "corkoro.config.json"),
    await readFile(config),
  );
  await writeFile(path.join(vault, "内容", "同名.md"), "应选择这篇");
  await writeFile(path.join(vault, "同名.md"), "其他笔记");
  const { Plugin, adapter } = await loadBundle(vault);
  const plugin = new Plugin();
  plugin.app = { vault: { adapter } };
  plugin.settings.configPath = "网站入口/corkoro.config.json";
  const filename = await plugin.configFile();
  assert.equal(
    filename,
    path.join(await realpath(siteDirectory), "corkoro.config.json"),
  );
  assert.equal(await plugin.articleSource(filename, "内容/同名.md"), "同名.md");
  await assert.rejects(plugin.articleSource(filename, "同名.md"), /指定目录内/);
  plugin.app.workspace = { getLeavesOfType: () => [] };
  plugin.settings.nodePath = process.execPath;
  plugin.settings.cliPath = path.join(root, "stub.cjs");
  await writeFile(
    plugin.settings.cliPath,
    "console.log(JSON.stringify(" + JSON.stringify(desktopRelease) + "))",
  );
  const properties = { private: "keep" };
  plugin.app.vault.getFileByPath = (name) =>
    name === "内容/同名.md" ? { path: name } : null;
  plugin.app.fileManager = {
    processFrontMatter: async (_, update) => update(properties),
  };
  const { scope, version } = await plugin.selectionContext();
  const toggle = (value) =>
    plugin.setSelected("同名.md", value, scope, version);
  await assert.rejects(toggle(true), /配置已变化/);
  plugin.settings.selectionScope = scope;
  await toggle(true);
  assert.deepEqual(properties, { private: "keep", blog_publish: true });
  await toggle(false);
  assert.deepEqual(properties, { private: "keep", blog_publish: false });
  plugin.settings.selectionKey = "other";
  await assert.rejects(toggle(true), /配置已变化/);
  plugin.settings.configPath = "外部入口/未创建/配置.json";
  await assert.rejects(plugin.configFile(), /指定目录内/);
});

test("connection check rejects legacy CLIs before inspecting the Vault", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "corkoro-probe-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { Plugin, adapter } = await loadBundle(root);
  const plugin = new Plugin();
  plugin.app = { vault: { adapter } };
  plugin.settings.nodePath = process.execPath;
  plugin.settings.cliPath = path.join(root, "stub.cjs");
  const marker = path.join(root, "scanned");
  const stub = async (response) =>
    writeFile(
      plugin.settings.cliPath,
      "if (process.argv[2] === 'capabilities') console.log(" +
        JSON.stringify(response) +
        ");" +
        "else { require('node:fs').writeFileSync(" +
        JSON.stringify(marker) +
        ", 'yes');" +
        "console.log(JSON.stringify(" +
        JSON.stringify({
          command: "inspect",
          schemaVersion: 1,
          ok: true,
          exitCode: 0,
          effect: "none",
          configVersion: null,
          diagnostics: [],
          data: { inventory: [], complete: true, skipped: [], unexamined: [] },
        }) +
        ")); }",
    );
  for (const response of [
    "0.0.0",
    JSON.stringify({ ...desktopRelease, desktopProtocol: 2 }),
    JSON.stringify({ ...desktopRelease, version: undefined }),
    JSON.stringify({ ...desktopRelease, version: "0.0.1" }),
  ]) {
    await stub(response);
    await assert.rejects(plugin.inspectVault(), /pnpm run build/);
  }
  await assert.rejects(readFile(marker), { code: "ENOENT" });
  await stub(JSON.stringify(desktopRelease));
  assert.equal((await plugin.inspectVault()).ok, true);
  assert.equal(await readFile(marker, "utf8"), "yes");
  await stub(JSON.stringify({ ...desktopRelease, version: "0.0.1" }));
  await assert.rejects(plugin.inspectVault(), /配套安装/);
});

test("article activity is scoped, keeps reselected articles first and distinguishes local changes", () => {
  const root = path.resolve("fixture");
  const ctx = { scope: "one", vault: root, root };
  const times = new Map([
    ["a.md", 1],
    ["b.md", 2],
  ]);
  const plugin = {
    settings: { activity: "" },
    app: {
      vault: {
        getFileByPath(name) {
          return times.has(name) ? { stat: { mtime: times.get(name) } } : null;
        },
      },
    },
  };
  const a = { id: "a", source: "a.md", publish: true };
  const b = { id: "b", source: "b.md", publish: true };
  const selection = { entries: [a, b] };
  const states = () => activity(plugin, ctx, selection).map((r) => r.state);
  assert.deepEqual(states(), ["待构建", "待构建"]);
  assert.ok(trackAdditions(plugin, ctx, { entries: [b] }, selection));
  plugin.settings.activity = capture(plugin, ctx, selection);
  assert.deepEqual(states(), ["已构建", "已构建"]);
  assert.equal(activity(plugin, ctx, selection)[0].rank, 0);
  times.set("a.md", 3);
  b.publish = false;
  assert.deepEqual(states(), ["已编辑", "待移出"]);
  ctx.scope = "two";
  assert.deepEqual(states(), ["待构建", "已停用"]);
});
