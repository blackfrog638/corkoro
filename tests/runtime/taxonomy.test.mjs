import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { sealBundle } from "../../dist/packages/content-contract/src/bundle.js";
import { compareArticles } from "../../dist/tools/cli/src/article-review.js";
import { pathToFileURL } from "node:url";
import { readTaxonomy } from "../../dist/packages/publisher/src/taxonomy.js";
import { topics } from "../../dist/apps/web/src/topics.js";

test("category lists retain path order, repeated levels and literal slashes", () => {
  const read = (value) =>
    readTaxonomy("categories: " + value, { category: "categories" });
  assert.equal(read("[]"), undefined);
  assert.deepEqual(read("[A/B]"), read("A/B"));
  assert.deepEqual(read("[A, ' e\u0301 ', A]"), { category: ["A", "é", "A"] });
  for (const bad of ["[A, [B]]", "[A, true]", "[A, 2]", "{A: B}"])
    assert.throws(() => read(bad));
  const docs = [["A", "B"], ["A", "<C>", "B"], ["D", "B"], "A", "A/B"].map(
    (category, i) => ({
      taxonomy: { category },
      title: "Doc" + i,
      route: "/" + i + "/",
    }),
  );
  const { indexes, badges } = topics(docs, (r) => "/blog" + r);
  const tree = indexes[0].body;
  assert.match(tree, /A（3 篇）/);
  assert.match(tree, /A › &lt;C&gt; › B（1 篇）/);
  const ids = new Set([...tree.matchAll(/id="(term-\w+)"/g)].map((m) => m[1]));
  assert.equal(ids.size, 7);
  for (const d of docs)
    for (const m of badges(d).matchAll(/#(term-\w+)/g))
      assert.ok(ids.has(m[1]));
  assert.equal(
    badges(docs[0]).split("</a>")[0],
    badges(docs[3]).split("</a>")[0],
  );
});

test("only configured text properties are public", () => {
  const fields = { tags: "labels" };
  assert.equal(
    readTaxonomy("labels: [null, ' ']\ncategory: private", fields),
    undefined,
  );
  assert.deepEqual(readTaxonomy("labels: single", fields), {
    tags: ["single"],
  });
  for (const yaml of [
    "labels: [true]",
    "labels: [",
    "private: &x secret\nlabels: *x",
    "labels: a\nlabels: b",
  ])
    assert.throws(() => readTaxonomy(yaml, fields));
});

test("CLI previews and builds public topics and removes empty indexes", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "topics-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const vault = path.join(root, "vault");
  fs.cpSync("tests/fixtures/vault", vault, { recursive: true });
  const config = path.join(vault, "网站/selected.config.json");
  const read = (p) => fs.readFileSync(p, "utf8");
  const c = JSON.parse(read(config));
  c.output.directory = path.join(root, "output");
  c.site.address = { origin: "https://example.org", base: "/blog/" };
  const run = (command, ok = true) => {
    fs.writeFileSync(config, JSON.stringify(c));
    const r = spawnSync(
      process.execPath,
      ["dist/tools/cli/src/main.js", command, "--config", config, "--json"],
      { encoding: "utf8" },
    );
    assert.equal(r.status === 0, ok, r.stdout + r.stderr);
    return JSON.parse(r.stdout).data;
  };
  const first = path.join(vault, "文章/起步.md");
  const input =
    "---\npublished: 2026-12-01\nintro: <简介>\nheadline: 示例标题\nimage: attachments/diagram.svg\nblog_category: 技术/工具\nblog_tags: ['<note>', é, ' e\u0301 ']\ntags: PRIVATE_VALUE\n---\n" +
    read(first) +
    "\n\n<streambuf::const_buffers_type> $[x](\\frac{x}{G(x)})$\n";
  fs.writeFileSync(first, input);
  for (const file of ["网站/关于.md", "未选择.md"])
    fs.writeFileSync(
      path.join(vault, file),
      "---\nblog_tags: PRIVATE_VALUE\n---\n# 页面",
    );
  assert.equal(run("plan").articles[0].taxonomy, undefined);
  const mapping = {
    date: "published",
    summary: "intro",
    title: "headline",
    cover: "image",
    category: "blog_category",
    tags: "blog_tags",
  };
  const invoke = (...args) => {
    const r = spawnSync(
      process.execPath,
      [
        "dist/tools/cli/src/main.js",
        "content",
        ...args,
        "--config",
        config,
        "--json",
      ],
      { encoding: "utf8" },
    );
    const result = JSON.parse(r.stdout);
    assert.equal(r.status, result.exitCode);
    return result;
  };
  const old = invoke("list").configVersion;
  const save = (value, version) =>
    invoke("taxonomy", JSON.stringify(value), "--version", version);
  assert.equal(save({ category: "x", tags: "x" }, old).exitCode, 2);
  const updated = save(mapping, old);
  assert.equal(updated.effect, "committed");
  assert.equal(save(null, old).diagnostics[0].code, "CONFIG_CHANGED");
  assert.equal(save(mapping, updated.configVersion).data.changed, false);
  assert.deepEqual(JSON.parse(read(config)), {
    ...c,
    site: { ...c.site, taxonomy: mapping },
  });
  assert.equal(save(null, updated.configVersion).effect, "committed");
  assert.deepEqual(JSON.parse(read(config)), c);
  c.site.taxonomy = mapping;
  assert.deepEqual(run("plan").articles[0].taxonomy, {
    category: "技术/工具",
    tags: ["<note>", "é"],
  });
  const second = path.join(vault, "文章/相关阅读.md");
  fs.writeFileSync(second, "---\npublished: 2026-12-06\n---\n" + read(second));
  assert.ok(
    run("plan").assets.some((a) => a.reasons.some((r) => r.field === "cover")),
  );
  let site = run("build").siteDirectory;
  verifyArticleReview(root, site, c.output.directory);
  const html = (route) => read(path.join(site, route, "index.html"));
  assert.ok(
    html("").indexOf("/blog/related/") < html("").indexOf("/blog/first-post/"),
  );
  for (const route of ["", "first-post"]) {
    assert.match(html(route), /示例标题/);
    assert.match(html(route), /&lt;简介&gt;/);
    assert.match(html(route), /2026-12-01/);
    assert.ok(html(route).includes("/blog/assets/"));
  }
  assert.ok(
    html("first-post").includes("&lt;streambuf::const_buffers_type&gt;"),
  );
  assert.ok(html("first-post").includes("$[x](\\frac{x}{G(x)})$"));
  const tags = html("topics/tags");
  assert.match(tags, /&lt;note&gt;（1 篇）/);
  assert.ok(tags.includes("/blog/first-post/"));
  assert.ok(!tags.includes("PRIVATE_VALUE"));
  assert.match(html("topics/categories"), /技术\/工具/);
  for (const route of ["", "first-post"]) {
    const id = html(route).match(/\/blog\/topics\/tags\/#(term-\w+)/)[1];
    assert.ok(tags.includes('id="' + id + '"'));
  }
  assert.equal(read(first), input);
  for (const invalid of [
    input.replace("2026-12-01", "2026-02-30"),
    input.replace("attachments/diagram.svg", "../outside.svg"),
  ]) {
    fs.writeFileSync(first, invalid);
    run("plan", false);
  }
  fs.writeFileSync(first, input.replace("技术/工具", "[技术, 工具, 编译器]"));
  assert.deepEqual(run("plan").articles[0].taxonomy.category, [
    "技术",
    "工具",
    "编译器",
  ]);
  site = run("build").siteDirectory;
  assert.match(html("topics/categories"), /技术 › 工具 › 编译器（1 篇）/);
  assert.equal(
    (html("first-post").match(/\/blog\/topics\/categories\/#term-/g) ?? [])
      .length,
    3,
  );
  fs.writeFileSync(first, input.replace("技术/工具", "[[invalid]]"));
  run("build", false);
  assert.equal(html("topics/tags"), tags);
  c.publication.entries[0].publish = false;
  site = run("build").siteDirectory;
  assert.ok(!fs.existsSync(path.join(site, "topics/tags/index.html")));
  assert.ok(!html("").includes("/topics/categories/"));
});

function verifyArticleReview(root, site, output) {
  const current = JSON.parse(
    fs.readFileSync(path.join(site, "content.bundle.json"), "utf8"),
  );
  const { buildId, ...payload } = structuredClone(current);
  const [first, second] = payload.manifest.documents.filter(
    (d) => d.kind === "article",
  );
  [first.route, second.route] = [second.route, first.route];
  first.title = "旧标题";
  const previous = sealBundle(payload);
  const comparison = compareArticles(previous, current);
  assert.equal(comparison.changes.length, 2);
  assert.ok(
    comparison.changes.every((c) => c.reused && c.before.url !== c.after.url),
  );
  assert.deepEqual(compareArticles(current, current).changes, []);
  const mock = path.join(root, "fetch.mjs"),
    base = "https://example.org/blog/";
  const invoke = (body, target = base) => {
    fs.writeFileSync(
      mock,
      `globalThis.fetch=async(url,options)=>{
   if(url!=="${base}content.bundle.json"||options.credentials!=="omit"||options.redirect!=="error")throw Error("unexpected request");
   return new Response(${JSON.stringify(JSON.stringify(body))});
  }`,
    );
    const r = spawnSync(
      process.execPath,
      [
        "--import",
        pathToFileURL(mock).href,
        "dist/tools/cli/src/main.js",
        "compare-online",
        target,
        "--out-dir",
        output,
        "--json",
      ],
      { encoding: "utf8" },
    );
    const result = JSON.parse(r.stdout);
    assert.equal(result.effect, "none");
    return result;
  };
  assert.deepEqual(invoke(previous).data, comparison);
  assert.equal(
    invoke({ ...previous, buildId }).diagnostics[0].code,
    "ONLINE_BASELINE_UNAVAILABLE",
  );
  payload.manifest.site.address.base = "/other/";
  assert.equal(
    invoke(sealBundle(payload)).diagnostics[0].code,
    "ONLINE_BASELINE_UNAVAILABLE",
  );
  assert.equal(invoke(previous, "https://other.example/").exitCode, 2);
}
