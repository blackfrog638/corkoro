import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import {
  discoverThemes,
  generateThemes,
} from "../../tools/discover-themes.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "corkoro-theme-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const contract = join(root, "packages/content-contract/src");
  const web = join(root, "apps/web/src");
  const themes = join(web, "themes");
  mkdirSync(contract, { recursive: true });
  mkdirSync(themes, { recursive: true });
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  const base = JSON.parse(
    readFileSync(
      new URL("../../apps/web/src/themes/default/theme.json", import.meta.url),
      "utf8",
    ),
  );
  function add(id) {
    const dir = join(themes, id);
    mkdirSync(dir);
    writeFileSync(
      join(dir, "theme.json"),
      JSON.stringify({ ...base, label: id }),
    );
    // Discovery must never execute the source template.
    writeFileSync(join(dir, "index.ts"), 'throw Error("executed")');
    writeFileSync(
      join(dir, "index.js"),
      "export default {home:()=>" + JSON.stringify(id) + "}",
    );
    return dir;
  }
  return { root, themes, add, base, web, contract };
}

test("adding and removing one folder updates the catalog and renderer together", async (t) => {
  const { root, add, web, contract } = fixture(t);
  add("default");
  add("folio");
  const extra = add("aurora");
  const css = '.test{content:"中文"}';
  writeFileSync(join(extra, "styles.css"), css);
  async function verify(ids, revision) {
    generateThemes(root);
    const load = (dir, file) =>
      import(pathToFileURL(join(dir, file)).href + "?" + revision);
    const { themeIds, catalog } = await load(
      contract,
      "theme-catalog.generated.ts",
    );
    const { themes } = await load(web, "themes.generated.ts");
    assert.deepEqual(themeIds, ids);
    assert.deepEqual(Object.keys(themes), ids);
    for (const id of ids) {
      assert.equal(catalog[id].label, id);
      assert.equal(themes[id].home(), id);
      assert.equal(themes[id].styles, id === "aurora" ? css : "");
    }
  }
  await verify(["default", "aurora", "folio"], 1);
  renameSync(extra, join(root, "removed"));
  await verify(["default", "folio"], 2);
});

test("discovery rejects incomplete, ambiguous and incompatible themes", (t) => {
  const { themes, add, base } = fixture(t);
  const scan = () => discoverThemes(themes);
  assert.throws(scan, /required default/);
  add("default");
  const other = add("other");
  const manifest = join(other, "theme.json");
  for (const patch of [
    { label: "default" },
    { apiVersion: 2 },
    { defaults: {} },
    { defaults: { ...base.defaults, fontSize: 0 } },
    { script: "script.js" },
  ]) {
    writeFileSync(manifest, JSON.stringify({ ...base, ...patch }));
    assert.throws(scan, /other/);
  }
  writeFileSync(manifest, '{"label":"first","label":"second"}');
  assert.throws(scan, /duplicate key/);
  renameSync(join(other, "index.ts"), join(other, "missing.ts"));
  assert.throws(scan, /index.ts/);
  renameSync(other, join(themes, "BAD"));
  assert.throws(scan, /lowercase/);
});
