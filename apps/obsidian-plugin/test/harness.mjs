import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire, isBuiltin } from "node:module";
import { promisify } from "node:util";
import { runInNewContext } from "node:vm";

// Load the shipped CommonJS plugin in isolation. Only the Obsidian host and,
// for deterministic race tests, the CLI process boundary are substituted.
export async function loadBundle(vault, execute, host = {}) {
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
          ...host,
        };
      }
      assert.ok(isBuiltin(id), `Unbundled dependency: ${id}`);
      if (id === "node:child_process" && execute) {
        const run = async (_file, [, ...args], options) => {
          assert.equal(options.shell, false);
          return { stdout: JSON.stringify(await execute(args, options)) };
        };
        const execFile = (file, args, options, done) =>
          run(file, args, options).then(
            ({ stdout }) => done(null, stdout),
            done,
          );
        execFile[promisify.custom] = run;
        return {
          execFile,
          spawn: () => assert.fail("Unexpected preview process"),
        };
      }
      return require(id);
    },
    URL,
    process: { env: {} },
    AbortController,
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
    TextDecoder,
    TextEncoder,
  });
  return { Plugin: module.exports.default, adapter: new FileSystemAdapter() };
}

export async function workspacePlugin(vault, execute) {
  const { Plugin, adapter } = await loadBundle(vault, execute);
  const plugin = new Plugin();
  const views = new Map(),
    leaves = [],
    commands = new Map(),
    listeners = new Map();
  let reveals = 0;
  plugin.loadData = async () => null;
  plugin.saveData = async () => {};
  plugin.registerView = (id, create) => views.set(id, create);
  plugin.addCommand = (c) => commands.set(c.id, c);
  plugin.addRibbonIcon = (_icon, _title, callback) => {
    plugin.ribbon = callback;
  };
  plugin.addSettingTab = plugin.registerEvent = () => {};
  plugin.app = {
    vault: { adapter, on() {} },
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
  const view = leaves[0].view;
  view.contentEl = { empty() {}, querySelector: () => null };
  return { plugin, leaves, commands, listeners, view, reveals: () => reveals };
}
