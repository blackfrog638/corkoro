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
          Plugin: class {},
          PluginSettingTab: class {},
          FileSystemAdapter,
        };
      }
      assert.ok(isBuiltin(id), `Unbundled dependency: ${id}`);
      return require(id);
    },
    URL,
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
  plugin.settings.configPath = "外部入口/未创建/配置.json";
  await assert.rejects(plugin.configFile(), /指定目录内/);
});
