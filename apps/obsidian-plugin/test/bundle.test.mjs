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
import { createRequire, isBuiltin } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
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

async function loadBundle(vault) {
  class FileSystemAdapter {
    getBasePath() {
      return vault;
    }
  }
  const entry = new URL("../dist/corkoro/main.js", import.meta.url);
  const module = { exports: {} };
  const require = createRequire(entry);
  const source = await readFile(entry, "utf8");
  runInNewContext(source, {
    module,
    exports: module.exports,
    require(id) {
      if (id === "obsidian") {
        return {
          Modal: class {},
          ItemView: class {},
          Plugin: class {},
          PluginSettingTab: class {},
          FileSystemAdapter,
        };
      }
      assert.ok(isBuiltin(id), `Unbundled dependency: ${id}`);
      return require(id);
    },
    URL,
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
    TextDecoder,
    TextEncoder,
  });
  return { Plugin: module.exports.default, adapter: new FileSystemAdapter() };
}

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

async function workspacePlugin() {
  const { Plugin } = await loadBundle();
  const plugin = new Plugin();
  const views = new Map(),
    leaves = [],
    commands = new Map(),
    listeners = new Map();
  let reveals = 0;
  plugin.loadData = async () => null;
  plugin.registerView = (id, create) => views.set(id, create);
  plugin.addCommand = (c) => commands.set(c.id, c);
  plugin.addRibbonIcon = (_icon, _title, callback) => {
    plugin.ribbon = callback;
  };
  plugin.addSettingTab = plugin.registerEvent = () => {};
  plugin.app = {
    vault: { on() {} },
    workspace: {
      on: (id, fn) => listeners.set(id, fn),
      getLeavesOfType: (type) =>
        leaves.filter((l) => l.view.getViewType() === type),
      getLeaf(mode) {
        assert.equal(mode, "tab");
        return {
          async setViewState({ type }) {
            this.view = views.get(type)(this);
            leaves.push(this);
          },
        };
      },
      async revealLeaf() {
        reveals++;
      },
    },
  };
  await plugin.onload();
  await plugin.ribbon();
  return { plugin, leaves, commands, listeners, reveals: () => reveals };
}
test("ribbon and command reuse a native blog tab and preserve current note intent", async () => {
  const { leaves, commands, reveals, listeners } = await workspacePlugin();
  assert.equal(leaves[0].view.getViewType(), "corkoro-blog");
  assert.ok(listeners.has("file-menu"));
  await commands.get("open-publishing").callback();
  assert.equal(leaves.length, 1);
  assert.equal(reveals(), 2);
  let selected;
  leaves[0].view.navigate = (file, action) => (selected = [file, action]);
  commands
    .get("current-note")
    .editorCallback(null, { file: { path: "中文/测试.md" } });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(selected, ["中文/测试.md", "select"]);
});
test("changed notes invalidate previous comparisons and closed workspaces stop timers", async () => {
  const { leaves } = await workspacePlugin();
  const view = leaves[0].view;
  view.visible = true;
  view.contentEl = { empty() {} };
  view.online = {};
  view.comparison = {};
  view.planData = {};
  view.notesChanged();
  assert.equal(view.online, undefined);
  assert.equal(view.comparison, undefined);
  assert.equal(view.planData, undefined);
  await view.onClose();
  assert.equal(view.visible, false);
});
test("Pages results stay bound to the reviewed deployment and never push", async (t) => {
  const { plugin, leaves } = await workspacePlugin();
  const view = leaves[0].view;
  const root = await mkdtemp(path.join(os.tmpdir(), "corkoro-status-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const r = {
    repository: root,
    branch: "main",
    output: root,
    remote: "https://github.com/example/demo.git",
    expected: "1".repeat(40),
    commit: "2".repeat(40),
    id: "sha256:" + "3".repeat(64),
  };
  const settings = plugin.settings;
  Object.assign(settings, {
    blogRepository: root,
    publishBranch: r.branch,
    remote: r.remote,
    receipt: JSON.stringify(r),
    nodePath: process.execPath,
    cliPath: path.join(root, "status.cjs"),
  });
  plugin.saveData = async () => {};
  view.visible = true;
  view.contentEl = { querySelector: () => null };
  const status = async (expected) => {
    await writeFile(
      settings.cliPath,
      "if(process.argv[2]==='capabilities'){console.log(JSON.stringify(" +
        JSON.stringify(desktopRelease) +
        "));}else if(process.argv[2]!=='status')process.exit(1);else console.log(" +
        JSON.stringify(
          JSON.stringify({
            command: "status",
            schemaVersion: 1,
            ok: true,
            exitCode: 0,
            effect: "none",
            configVersion: null,
            diagnostics: [],
            data: {
              repository: "example/demo",
              branch: "main",
              expected,
              liveCommit: expected,
              state: "live",
            },
          }),
        ) +
        ")",
    );
    return view.pages(r);
  };
  await assert.rejects(status(r.expected));
  assert.equal(settings.pushedCommit, "");
  assert.match(await status(r.commit), /已上线/);
  assert.equal(settings.pushedCommit, r.commit);
  assert.equal(JSON.parse(settings.history).length, 1);
  settings.publishBranch = "different";
  assert.match(await view.pages(r), /已变化/);
});

test("private edits don't schedule scans, selected body edits invalidate reviews, and flag edits coalesce", async () => {
  const { leaves, plugin } = await workspacePlugin();
  const view = leaves[0].view;
  const root = path.resolve("fixture");
  view.context = {
    root,
    vault: root,
    key: "selected",
    filename: path.join(root, "config.json"),
    config: { site: { pages: [], taxonomy: { slug: "slug" } } },
  };
  view.selection = {
    sources: ["private.md", "public.md"],
    entries: [{ publish: true, source: "public.md", slug: "public" }],
  };
  view.visible = true;
  view.comparison = {};
  let scans = 0;
  view.render = () => {};
  view.reloadBlog = async () => {
    scans++;
    return "";
  };
  assert.equal(plugin.settings.reminders, "");
  for (let i = 0; i < 50; i++) {
    view.fileEdited("private.md");
    view.metadataChanged("private.md", {});
  }
  assert.ok(view.comparison);
  view.fileEdited("public.md");
  view.metadataChanged("public.md", { selected: true });
  assert.equal(view.comparison, undefined);
  await new Promise((r) => setTimeout(r, 850));
  assert.equal(scans, 0);
  for (let i = 0; i < 8; i++)
    view.metadataChanged("private.md", { selected: true });
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(scans, 1);
  view.metadataChanged("public.md", { selected: true, slug: "updated" });
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(scans, 2);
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
