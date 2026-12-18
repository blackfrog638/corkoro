import { desktopRelease } from "../../../packages/content-contract/src/desktop.ts";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { workspacePlugin } from "./harness.mjs";
import { secretId } from "../src/comment-credentials.ts";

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
  view.session.visible = true;
  view.contentEl = { empty() {} };
  view.session.online = {};
  view.session.comparison = {};
  view.session.planData = {};
  view.notesChanged();
  assert.equal(view.session.online, undefined);
  assert.equal(view.session.comparison, undefined);
  assert.equal(view.session.planData, undefined);
  await view.onClose();
  assert.equal(view.session.visible, false);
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
    selectionScope: "fixture",
    committedSelection: JSON.stringify(["fixture", "config", r.id]),
    nodePath: process.execPath,
    cliPath: path.join(root, "status.cjs"),
  });
  plugin.saveData = async () => {};
  view.session.visible = true;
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
    return view.publishing.pages(r);
  };
  await assert.rejects(status(r.expected));
  assert.equal(settings.pushedCommit, "");
  assert.match(await status(r.commit), /已上线/);
  assert.equal(settings.pushedCommit, r.commit);
  assert.equal(JSON.parse(settings.history).length, 1);
  settings.selectionScope = "different-site";
  assert.match(await view.publishing.pages(r), /已变化/);
  await assert.rejects(
    view.publishing.push(r, view.session.panelRevision),
    /已变化/,
  );
  settings.selectionScope = "fixture";
  settings.publishBranch = "different";
  assert.match(await view.publishing.pages(r), /已变化/);
});

test("private edits don't schedule scans, selected body edits invalidate reviews, and flag edits coalesce", async () => {
  const { leaves, plugin } = await workspacePlugin();
  const view = leaves[0].view;
  const root = path.resolve("fixture");
  view.session.context = {
    root,
    vault: root,
    key: "selected",
    filename: path.join(root, "config.json"),
    config: {
      site: {
        pages: [],
        friends: { source: "./友链.md" },
        taxonomy: { slug: "slug" },
      },
    },
  };
  view.session.selection = {
    sources: ["private.md", "public.md"],
    entries: [{ publish: true, source: "public.md", slug: "public" }],
  };
  view.session.visible = true;
  view.session.comparison = {};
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
  assert.ok(view.session.comparison);
  view.fileEdited("友链.md");
  assert.equal(view.session.comparison, undefined);
  view.session.comparison = {};
  view.message = "检查完成，可以构建。";
  view.fileEdited("public.md");
  assert.equal(view.message, "");
  view.metadataChanged("public.md", { selected: true });
  assert.equal(view.session.comparison, undefined);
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

test("closing during sync discards the old result and reopening reloads once", async () => {
  const { plugin, view } = await workspacePlugin();
  const gate = Promise.withResolvers();
  let loads = 0;
  plugin.selectionContext = async () => {
    loads++;
    if (loads === 1) return gate.promise;
    return { scope: "new", config: {}, version: "new" };
  };
  view.render = () => {};
  view.session.open();
  const old = view.act(() => view.reloadBlog());
  view.navigate("old.md", "preview");
  await view.onClose();
  await view.onOpen();
  gate.reject(new Error("old failure"));
  await old;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(loads, 2);
  assert.equal(view.busy, false);
  assert.equal(view.failed, false);
  assert.equal(view.request, undefined);
  assert.equal(view.session.context.scope, "new");
  assert.equal(view.message, "");
  await view.onClose();
});

test("a note edit during CLI preflight prevents deployment of the previous review", async () => {
  const calls = [];
  const { plugin, view } = await workspacePlugin(undefined, ([command]) => {
    calls.push(command);
    view.notesChanged();
    return desktopRelease;
  });
  const repository = path.resolve("local-repo"),
    outputDirectory = path.resolve("output");
  const ctx = { scope: "one", version: "current" };
  const report = {
    buildId: "build",
    branch: "main",
    conflict: [],
    commit: "a".repeat(40),
    deploymentId: "sha256:" + "b".repeat(64),
  };
  const reviewed = { repository, outputDirectory, report };
  Object.assign(plugin.settings, {
    nodePath: process.execPath,
    cliPath: path.resolve("fake.cjs"),
    blogRepository: repository,
    publishBranch: report.branch,
    builtSelection: view.session.buildKey(ctx, report.buildId),
  });
  plugin.configuredOutput = async () => outputDirectory;
  view.session.open();
  view.session.sync = async () => ctx;
  view.session.comparison = reviewed;
  try {
    await assert.rejects(
      view.publishing.commit(reviewed, plugin.settings.remote),
      /目标已变化/,
    );
    assert.deepEqual(calls, ["capabilities"]);
    assert.equal(view.session.comparison, undefined);
    assert.equal(plugin.settings.receipt, "");
  } finally {
    await view.onClose();
  }
});

test("a delayed Pages response cannot update a reopened panel or restart polling", async () => {
  const sent = Promise.withResolvers(),
    response = Promise.withResolvers();
  const { plugin, view } = await workspacePlugin(undefined, ([command]) => {
    if (command === "capabilities") return desktopRelease;
    assert.equal(command, "status");
    sent.resolve();
    return response.promise;
  });
  const r = {
    repository: path.resolve("fixture"),
    output: path.resolve("output"),
    branch: "main",
    remote: "https://github.com/example/demo.git",
    expected: "1".repeat(40),
    commit: "2".repeat(40),
    id: "sha256:" + "3".repeat(64),
  };
  Object.assign(plugin.settings, {
    nodePath: process.execPath,
    cliPath: path.resolve("fake.cjs"),
    blogRepository: r.repository,
    remote: r.remote,
    publishBranch: r.branch,
    selectionScope: "one",
    receipt: JSON.stringify(r),
    committedSelection: JSON.stringify(["one", "current", r.id]),
  });
  view.session.open();
  const poll = view.publishing.pages(r, 8);
  await sent.promise;
  await view.onClose();
  view.session.open();
  response.resolve({
    schemaVersion: 1,
    command: "status",
    ok: true,
    exitCode: 0,
    configVersion: null,
    effect: "none",
    diagnostics: [],
    data: {
      repository: "example/demo",
      branch: r.branch,
      expected: r.commit,
      liveCommit: null,
      state: "pending",
    },
  });
  await assert.rejects(poll, /已关闭/);
  assert.equal(view.publishing.poll, undefined);
  assert.equal(plugin.settings.history, "[]");
  await view.onClose();
});

test("preview cancellation and target changes during preflight never start a child", async () => {
  const { plugin, view } = await workspacePlugin(undefined, ([command]) => {
    assert.equal(command, "capabilities");
    return desktopRelease;
  });
  Object.assign(plugin.settings, {
    nodePath: process.execPath,
    cliPath: path.resolve("fake.cjs"),
  });
  view.session.open();
  const preview = () =>
    plugin.startPreview(
      plugin.settings,
      path.resolve("output"),
      undefined,
      view.session.guard(),
    );
  const pending = preview();
  await plugin.stopPreview();
  assert.equal(await pending, undefined);
  const changed = preview();
  plugin.settings.configPath = "other/config.json";
  await assert.rejects(changed, /目标已变化/);
  assert.equal(plugin.previewRunning, false);
  await view.onClose();
});

test("a switched comment connection stops pending reminder requests and stale counts", async () => {
  const calls = [];
  let switchAt = "capabilities";
  const { plugin } = await workspacePlugin(undefined, ([command], options) => {
    calls.push([command, options.env.CORKORO_ADMIN_TOKEN]);
    if (command === switchAt) {
      plugin.connectionChanged();
      plugin.reminders.stop();
    }
    if (command === "capabilities") return desktopRelease;
    return {
      ok: true,
      exitCode: 0,
      command: "comments list",
      data: { comments: [] },
    };
  });
  const origin = "https://preview.example";
  Object.assign(plugin.settings, {
    nodePath: process.execPath,
    cliPath: path.resolve("fake.cjs"),
    commentProfile: "preview",
    previewAdminOrigin: origin,
    reminders: JSON.stringify(["preview", origin]),
  });
  plugin.app.secretStorage = {
    getSecret: (id) => (id === secretId(origin) ? "test-secret" : undefined),
  };
  await plugin.reminders.poll();
  assert.deepEqual(calls, [["capabilities", undefined]]);
  switchAt = "comments";
  await plugin.reminders.poll();
  assert.deepEqual(calls.slice(-2), [
    ["capabilities", undefined],
    ["comments", "test-secret"],
  ]);
  assert.equal(plugin.pendingCount, "");
  switchAt = "";
  await plugin.reminders.poll();
  assert.equal(plugin.pendingCount, "0");
});
