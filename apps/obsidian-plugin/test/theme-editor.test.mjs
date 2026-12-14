import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadBundle } from "./harness.mjs";
import { themeLabels } from "../../../dist/packages/content-contract/src/theme.js";

// Only model host controls used by the installed settings tab and site dialog.
// The plugin reads a real Vault configuration and saves through the actual CLI.
function settingsHost() {
  const controls = new Map();
  class Element {
    value = "";
    validity = { badInput: false };
    options = [];
    get valueAsNumber() {
      return Number(this.value);
    }
    createDiv() {
      return new Element();
    }
    createEl(tag, attrs = {}) {
      const el = new Element();
      el.text = attrs.text;
      if (tag === "span") this.label = attrs.text;
      if (tag === "option") this.options.push(el);
      if (tag === "button") controls.set(el.text, el);
      if (tag === "textarea") controls.set(attrs.attr["aria-label"], el);
      if (tag === "input" || tag === "select") controls.set(this.label, el);
      return el;
    }
    setText(text) {
      this.text = text;
      controls.set("status", this);
    }
    setAttribute() {}
    empty() {}
    select() {}
  }
  class Setting {
    setName(label) {
      this.label = label;
      return this;
    }
    setHeading() {
      return this;
    }
    setDesc() {
      return this;
    }
    addToggle() {
      return this;
    }
    addDropdown() {
      return this;
    }
    addText(fn) {
      this.inputEl = new Element();
      controls.set(this.label, this.inputEl);
      fn(this);
      return this;
    }
    setValue(val) {
      this.inputEl.value = val.replace(/[\r\n]/g, "");
      return this;
    }
    setPlaceholder() {
      return this;
    }
    onChange() {
      return this;
    }
    addButton(fn) {
      fn(this);
      return this;
    }
    setButtonText(text) {
      controls.set(text, this);
      return this;
    }
    setCta() {
      return this;
    }
    setDisabled() {
      return this;
    }
    onClick(fn) {
      this.onclick = fn;
      return this;
    }
  }
  return {
    get: (key) => controls.get(key),
    host: {
      PluginSettingTab: class {
        containerEl = new Element();
      },
      Modal: class {
        contentEl = new Element();
        setTitle() {}
        open() {}
        close() {}
      },
      Notice: class {},
      Setting,
    },
  };
}

test("installed theme editor imports only valid presets, previews form defaults and persists through content site", async (t) => {
  const vault = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "corkoro-editor-")),
  );
  t.after(async () => rm(vault, { force: true, recursive: true }));
  const { get, host } = settingsHost();
  const { Plugin, adapter } = await loadBundle(vault, undefined, host);
  const plugin = new Plugin();
  plugin.app = { vault: { adapter } };
  Object.assign(plugin.settings, {
    nodePath: process.execPath,
    cliPath: fileURLToPath(
      new URL("../../../dist/tools/cli/src/main.js", import.meta.url),
    ),
  });
  const config = path.join(vault, plugin.settings.configPath);
  await mkdir(path.dirname(config), { recursive: true });
  const initial = JSON.parse(
    await readFile(
      new URL(
        "../../../tests/fixtures/vault/网站/corkoro.config.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  initial.site.profile = { name: "作者", bio: "第一行\n第二行", socials: [] };
  initial.site.friends = [
    { name: "朋友", url: "https://example.org", description: "" },
  ];
  await writeFile(config, JSON.stringify(initial));
  const saved = async () => JSON.parse(await readFile(config, "utf8"));
  let tab;
  // Obtain the actual settings tab registered on plugin load.
  plugin.loadData = async () => null;
  plugin.registerView =
    plugin.addCommand =
    plugin.addRibbonIcon =
    plugin.registerEvent =
      () => {};
  plugin.app.workspace = { on() {} };
  plugin.app.vault.on = () => {};
  plugin.addSettingTab = (actual) => {
    tab = actual;
  };
  await plugin.onload();
  tab.display();
  const open = () => get("编辑网站资料").onclick();
  const save = () => get("保存网站资料").onclick();
  await open();
  get("生成主题 JSON").onclick();
  assert.deepEqual(JSON.parse(get("主题 JSON").value), {
    ...initial.theme,
    apiVersion: 1,
  });
  assert.deepEqual(await saved(), initial);
  const fields = {
    name: "folio",
    apiVersion: 1,
    settings: {
      accentColor: "#CD5642",
      colorMode: "dark",
      contentWidth: 830,
      articleLayout: "list",
      homeLabel: "工作室",
    },
  };
  const apply = (text) => {
    get("主题 JSON").value = text;
    get("应用到表单").onclick();
  };
  apply(JSON.stringify(fields));
  assert.equal(get("网站主题").value, "folio");
  assert.equal(get("首页题签").value, "工作室");
  assert.equal(get("文章排列").value, "list");
  assert.equal(get("正文字号（14–24 px）").placeholder, "18");
  apply(
    '{"name":"default","name":"folio","settings":{"colorMode":"light","accentColor":"#000000"}}',
  );
  assert.match(get("status").text, /无法导入/);
  apply(JSON.stringify({ ...fields, css: "body{}" }));
  assert.match(get("status").text, /无法导入/);
  apply(JSON.stringify({ ...fields, apiVersion: 2 }));
  assert.match(get("status").text, /apiVersion/);
  get("生成主题 JSON").onclick();
  assert.deepEqual(JSON.parse(get("主题 JSON").value), fields);
  const font = get("正文字号（14–24 px）");
  font.value = "25";
  await save();
  assert.match(get("status").text, /宽度和字号/);
  assert.deepEqual(await saved(), initial);
  font.value = "20";
  await save();
  fields.settings.fontSize = 20;
  assert.deepEqual(await saved(), { ...initial, theme: fields });
  await open();
  get("网站名称").value = "改名";
  await save();
  assert.equal((await saved()).site.title, "改名");
  assert.deepEqual((await saved()).theme, fields);
  await open();
  const theme = get("网站主题");
  assert.deepEqual(
    theme.options.map((item) => [item.value, item.text]),
    Object.entries(themeLabels),
  );
  theme.value = "default";
  theme.onchange();
  assert.equal(get("首页题签").value, "工作室");
  get("恢复本主题默认值").onclick();
  assert.deepEqual((await saved()).theme, fields);
  await save();
  assert.deepEqual((await saved()).theme, initial.theme);
});
