import { startPreview } from "../../dist/apps/web/src/preview.js";
import { connectBranch } from "../../dist/tools/cli/src/github.js";
import { uploadSite } from "../../dist/tools/cli/src/upload.js";
import { captureDeployment } from "../../dist/apps/web/src/deployment.js";
import { parseDeployment } from "../../dist/packages/content-contract/src/deployment.js";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { envelopeSchema } from "../../dist/packages/content-contract/src/index.js";
import { readSite } from "../../dist/apps/web/src/index.js";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "corkoro-sites-"));
const vault = path.join(root, "vault");
await fs.cp(new URL("../../tests/fixtures/vault", import.meta.url), vault, {
  recursive: true,
});
const cli = fileURLToPath(
  new URL("../../dist/tools/cli/src/main.js", import.meta.url),
);
async function inventory(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    assert.ok(!entry.isSymbolicLink());
    if (entry.isDirectory()) files.push(...(await inventory(target)));
    else
      files.push([
        path.relative(vault, target),
        createHash("sha256")
          .update(await fs.readFile(target))
          .digest("hex"),
      ]);
  }
  return files.sort((a, b) => a[0].localeCompare(b[0]));
}

async function verifyComparison(output, snapshot) {
  const run = promisify(execFile);
  const repository = path.join(root, "博客 仓库");
  await fs.mkdir(repository);
  const git = async (...args) =>
    (
      await run("git", ["-C", repository, ...args], { windowsHide: true })
    ).stdout.trim();
  const commit = async () => {
    await git("add", ".");
    await git(
      "-c",
      "user.name=Corkoro Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-qm",
      "fixture",
    );
    return git("rev-parse", "HEAD");
  };
  await git("init", "-q", "-b", "publish");
  await fs.writeFile(path.join(repository, "index.html"), "previous");
  await fs.writeFile(path.join(repository, "old.html"), "retained");
  const base = await commit();
  await git("switch", "-qc", "conflicting");
  await fs.unlink(path.join(repository, "index.html"));
  await fs.mkdir(path.join(repository, "index.html"));
  await fs.writeFile(
    path.join(repository, "index.html", "child"),
    "directory entry",
  );
  const conflictBase = await commit();
  await fs.writeFile(path.join(repository, "untracked.txt"), "dirty checkout");
  const before = await git("status", "--porcelain");
  const pointer = await fs.readFile(path.join(output, "site.current.json"));

  const compare = async (branch, expected, repo = repository) => {
    const args = [
      cli,
      "compare-site",
      "--out-dir",
      output,
      "--repo",
      repo,
      "--branch",
      branch,
      "--json",
    ];
    const result = await run(process.execPath, args, {
      cwd: root,
      windowsHide: true,
    }).catch((error) => error);
    assert.equal(result.code ?? 0, expected, result.stderr);
    const envelope = envelopeSchema.parse(JSON.parse(result.stdout));
    assert.equal(envelope.exitCode, expected);
    assert.equal(envelope.effect, "none");
    return envelope.data;
  };
  const report = await compare("publish", 0);
  assert.equal(report.commit, base);
  assert.equal(report.buildId, snapshot.buildId);
  assert.equal(report.deploymentId, snapshot.deploymentId);
  assert.deepEqual(report.update, ["index.html"]);
  assert.ok(report.add.includes("pagefind/pagefind.js"));
  assert.deepEqual(report.preserve, ["old.html"]);
  const conflict = await compare("conflicting", 3);
  assert.equal(conflict.commit, conflictBase);
  assert.deepEqual(conflict.conflict, ["index.html"]);
  await git("tag", "refs/heads/missing", base);
  assert.equal(await compare("missing", 4), null);
  assert.equal(
    await compare("conflicting", 2, path.join(repository, "index.html")),
    null,
  );
  assert.equal(await git("rev-parse", "publish"), base);
  assert.equal(await git("rev-parse", "conflicting"), conflictBase);
  await git("config", "user.name", "Corkoro Test");
  await git("config", "user.email", "test@example.invalid");
  const deploy = async (
    expected,
    deploymentId,
    code,
    extra = [],
    directory = output,
  ) => {
    const args = [
      cli,
      "deploy",
      "--out-dir",
      directory,
      "--repo",
      repository,
      "--branch",
      "publish",
      "--expected",
      expected,
      "--deployment-id",
      deploymentId,
      ...extra,
      "--json",
    ];
    const result = await run(process.execPath, args).catch((error) => error);
    assert.equal(result.code ?? 0, code, result.stdout);
    return envelopeSchema.parse(JSON.parse(result.stdout));
  };
  await deploy(base, report.deploymentId, 2, ["--snapshot", "unused.json"]);
  await deploy(base, "sha256:" + "0".repeat(64), 3);
  await deploy(conflictBase, report.deploymentId, 4);
  assert.equal(await git("rev-parse", "publish"), base);
  const remote = path.join(root, "博客远端.git");
  const clone = path.join(root, "独立发布副本");
  await connectBranch("clone", remote, repository, "publish");
  assert.equal(
    (await connectBranch("clone", clone, remote, "publish")).commit,
    base,
  );
  assert.equal(
    (await connectBranch("test", clone, remote, "publish")).commit,
    base,
  );
  await git("remote", "add", "pages", "https://github.com/example/blog.git");
  await git("remote", "add", "other", "https://github.com/example/other.git");
  const discovered = await run(process.execPath, [
    cli,
    "github",
    "remotes",
    repository,
    "--json",
  ]);
  assert.deepEqual(
    JSON.parse(discovered.stdout).remotes.map((r) => r.name),
    ["other", "pages"],
  );
  const local = await deploy(base, report.deploymentId, 0);
  assert.equal(local.effect, "committed");
  const push = () =>
    uploadSite(
      { output },
      repository,
      "publish",
      remote,
      base,
      local.data.commit,
      report.deploymentId,
    );
  assert.equal((await push()).changed, true);
  assert.equal((await push()).changed, false);
  assert.equal(
    (await connectBranch("test", clone, remote, "publish")).commit,
    local.data.commit,
  );
  assert.equal(local.data.commit, await git("rev-parse", "publish"));
  assert.equal(await git("rev-parse", "publish^"), base);
  assert.equal(await git("show", "publish:old.html"), "retained");
  assert.equal((await deploy(base, report.deploymentId, 0)).effect, "none");
  const after = await compare("publish", 0);
  assert.deepEqual(after.articles.changes, []);
  assert.deepEqual([...after.add, ...after.update, ...after.conflict], []);
  assert.equal(await git("status", "--porcelain"), before);
  assert.deepEqual(
    await fs.readFile(path.join(output, "site.current.json")),
    pointer,
  );
  const configDir = path.join(vault, "网站");
  const configPath = path.join(configDir, "withdrawal.config.json");
  const config = JSON.parse(
    await fs.readFile(path.join(configDir, "selected.config.json"), "utf8"),
  );
  const next = path.join(root, "withdrawn");
  config.output.directory = next;
  await fs.writeFile(configPath, JSON.stringify(config));
  await run(process.execPath, [
    cli,
    "content",
    "remove",
    "fixture-first",
    "--config",
    configPath,
    "--json",
  ]);
  await run(process.execPath, [cli, "build", "--config", configPath, "--json"]);
  const compared = await run(process.execPath, [
    cli,
    "compare-site",
    "--out-dir",
    next,
    "--repo",
    repository,
    "--branch",
    "publish",
    "--json",
  ]);
  const diff = JSON.parse(compared.stdout).data;
  assert.ok(
    diff.articles.changes.some(
      (row) => row.id === "fixture-first" && row.before && !row.after,
    ),
  );
  assert.ok(diff.remove.includes("first-post/index.html"));
  const published = await deploy(
    local.data.commit,
    diff.deploymentId,
    0,
    [],
    next,
  );
  await uploadSite(
    { output: next },
    repository,
    "publish",
    remote,
    local.data.commit,
    published.data.commit,
    diff.deploymentId,
  );
  const remotePaths = (
    await run("git", [
      "--git-dir",
      remote,
      "ls-tree",
      "-r",
      "--name-only",
      "publish",
    ])
  ).stdout.split(/\r?\n/);
  assert.ok(!remotePaths.includes("first-post/index.html"));
  assert.ok(
    remotePaths.includes("related/index.html") &&
      remotePaths.includes("old.html"),
  );
  const preview = await startPreview(next, 0);
  try {
    assert.equal(
      (await fetch(new URL("first-post/", preview.url))).status,
      404,
    );
    const related = await fetch(new URL("related/", preview.url));
    assert.equal(related.status, 200);
    const src = (await related.text()).match(/<img[^>]+src="([^"]+)"/)?.[1];
    assert.ok(src);
    assert.equal((await fetch(new URL(src, related.url))).status, 200);
    assert.ok(
      remotePaths.includes(
        decodeURIComponent(new URL(src, related.url).pathname.slice(1)),
      ),
    );
    assert.ok(
      !(await (await fetch(preview.url)).text()).includes("first-post/"),
    );
  } finally {
    await preview.close();
  }
}
for (const [name, expected] of [
  ["selected", 0],
  ["pages-only", 0],
  ["corkoro", 3],
  ["blocked", 3],
]) {
  const configPath = path.join(vault, "网站", `${name}.config.json`);
  const config = JSON.parse(await fs.readFile(configPath, "utf8"));
  const output = path.join(root, name);
  config.output.directory = output;
  if (name === "selected")
    await fs.appendFile(
      path.join(vault, "文章", "相关阅读.md"),
      "\n![共享图片](../attachments/diagram.svg)\n",
    );
  if (name === "pages-only")
    config.site.address = { origin: "https://example.org", base: "/blog/" };
  await fs.writeFile(configPath, JSON.stringify(config));
  const before = await inventory(vault);
  let stdout,
    code = 0;
  try {
    ({ stdout } = await promisify(execFile)(
      process.execPath,
      [cli, "build", "--config", configPath, "--json"],
      { cwd: root, timeout: 120000, windowsHide: true },
    ));
  } catch (error) {
    stdout = error.stdout;
    code = error.code;
  }
  assert.equal(code, expected, stdout);
  const result = envelopeSchema.parse(JSON.parse(stdout));
  assert.equal(result.exitCode, expected);
  assert.deepEqual(await inventory(vault), before, "Build changed input files");
  if (expected === 0) {
    const site = await readSite(output);
    assert.equal(site.buildId, result.data.buildId);
    assert.ok(site.files.some((f) => f.path === "content.bundle.json"));
    assert.ok(site.files.some((f) => f.path === "pagefind/pagefind.js"));
    const snapshot = await captureDeployment(output);
    if (name === "selected") await verifyComparison(output, snapshot);
    assert.equal(snapshot.buildId, site.buildId);
    const packaged = await promisify(execFile)(
      process.execPath,
      [
        fileURLToPath(new URL("../deployment/capture.mjs", import.meta.url)),
        output,
      ],
      { cwd: root, windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
    );
    assert.deepEqual(parseDeployment(Buffer.from(packaged.stdout)), snapshot);
    assert.equal(packaged.stderr, "");
    assert.deepEqual(
      snapshot.files.map(({ path, hash }) => ({ path, hash })),
      site.files,
    );
    assert.deepEqual(
      parseDeployment(Buffer.from(JSON.stringify(snapshot))),
      snapshot,
    );
    assert.deepEqual(await captureDeployment(output), snapshot);
    assert.ok(
      !JSON.stringify(snapshot).includes(root),
      "Snapshot leaked local paths",
    );
    await assert.rejects(captureDeployment(output, AbortSignal.abort()), {
      code: "CANCELLED",
    });
    const child = spawn(
      process.execPath,
      [cli, "preview", "--out-dir", output, "--port", "0", "--json"],
      {
        cwd: root,
        windowsHide: true,
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    const closed = once(child, "close");
    const lines = createInterface({ input: child.stdout });
    let url;
    try {
      const first = await lines[Symbol.asyncIterator]().next();
      assert.ok(!first.done, "Preview exited before reporting its URL");
      const preview = envelopeSchema.parse(JSON.parse(first.value));
      assert.equal(preview.data.buildId, site.buildId);
      url = preview.data.url;
      assert.equal(new URL(url).pathname, config.site.address?.base ?? "/");
      for (const file of site.files) {
        const response = await fetch(
          url + file.path.split("/").map(encodeURIComponent).join("/"),
        );
        assert.equal(response.status, 200, file.path);
        const digest =
          "sha256:" +
          createHash("sha256")
            .update(Buffer.from(await response.arrayBuffer()))
            .digest("hex");
        assert.equal(digest, file.hash, file.path);
        if (file.path.endsWith(".js"))
          assert.match(response.headers.get("content-type"), /javascript/);
        if (file.path.endsWith(".svg"))
          assert.equal(response.headers.get("content-type"), "image/svg+xml");
      }
    } finally {
      lines.close();
      child.kill();
      await closed;
    }
    await assert.rejects(fetch(url));
  } else {
    assert.equal(result.effect, "none");
    await assert.rejects(fs.stat(path.join(output, "site.current.json")), {
      code: "ENOENT",
    });
  }
  console.log(`${name}: expected exit ${expected}, inputs unchanged`);
}
async function verifyThemeSwitch() {
  const filename = path.join(vault, "网站", "theme.config.json");
  const config = JSON.parse(
    await fs.readFile(path.join(vault, "网站", "selected.config.json"), "utf8"),
  );
  const output = path.join(root, "themes");
  config.output.directory = "../../themes";
  config.site.address = { origin: "https://example.org", base: "/notes/" };
  config.site.commentsOrigin = "https://comments.example.org";
  config.site.taxonomy = {
    category: "category",
    tags: "tags",
    title: "title",
    date: "date",
  };
  config.publication.entries[0].slug = "中文";
  const article = path.join(vault, "文章", "起步.md");
  await fs.writeFile(
    article,
    "---\ntitle: 文集起步\ncategory: 开发\ntags: [示例]\ndate: 2026-01-01\n---\n" +
      (await fs.readFile(article, "utf8")),
  );
  const custom = JSON.parse(
    await fs.readFile(
      new URL("../../examples/site/folio.theme.json", import.meta.url),
      "utf8",
    ),
  );
  const build = async (theme, cwd) => {
    await fs.writeFile(filename, JSON.stringify({ ...config, theme }));
    const before = await inventory(vault);
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [cli, "build", "--config", filename, "--json"],
      { cwd, windowsHide: true, timeout: 120000 },
    );
    const result = envelopeSchema.parse(JSON.parse(stdout));
    assert.equal(result.ok, true);
    assert.deepEqual(await inventory(vault), before);
    const read = (file) =>
      fs.readFile(path.join(result.data.siteDirectory, file), "utf8");
    const home = await read("index.html");
    const post = await read("中文/index.html");
    assert.ok(home.includes('data-theme="' + theme.name + '"'));
    assert.ok(home.includes('href="/notes/%E4%B8%AD%E6%96%87/">文集起步</a>'));
    for (const page of [
      "about",
      "friends",
      "topics/categories",
      "topics/tags",
    ]) {
      assert.ok(home.includes('href="/notes/' + page + '/"'));
      assert.ok(
        (await read(page + "/index.html")).includes(
          'data-theme="' + theme.name + '"',
        ),
      );
    }
    assert.match(post, /<h1>文集起步<\/h1>/);
    assert.ok(post.includes('data-id="fixture-first"'));
    assert.ok(post.includes('src="/notes/comment-client.js"'));
    assert.match(await read("comment-client.js"), /\.\/comment-auth\.js/);
    assert.match(
      await read("comment-client.js"),
      /\.\/comment-annotations\.js/,
    );
    assert.match(await read("comment-annotations.js"), /selectionchange/);
    assert.match(await read("comment-auth.js"), /code_challenge/);
    assert.match(
      await read("assets/comment-login.html"),
      /data-login-api="https:\/\/comments\.example\.org"/,
    );
    assert.ok(post.includes('href="/notes/related/"'));
    assert.ok(post.includes('src="/notes/assets/'));
    const bundle = JSON.parse(await read("content.bundle.json"));
    assert.deepEqual(bundle.manifest.theme, theme);
    assert.doesNotMatch(
      JSON.stringify(bundle),
      /私人笔记|标记候选|selected\.config\.json/,
    );
    const index = JSON.parse(await read("pagefind/pagefind-entry.json"));
    assert.equal(
      Object.values(index.languages).reduce((n, l) => n + l.page_count, 0),
      3,
    );
    const { files } = await readSite(output);
    return {
      home,
      bundle,
      rss: await read("feed/rss.xml"),
      routes: files
        .map((f) => f.path)
        .filter(
          (file) => file.endsWith("/index.html") || file === "index.html",
        ),
    };
  };
  const first = await build(config.theme, root);
  const second = await build(custom, vault);
  assert.notEqual(first.bundle.buildId, second.bundle.buildId);
  assert.deepEqual(first.bundle.documents, second.bundle.documents);
  assert.deepEqual(
    first.bundle.manifest.documents,
    second.bundle.manifest.documents,
  );
  assert.deepEqual(first.bundle.assets, second.bundle.assets);
  assert.deepEqual(first.routes, second.routes);
  assert.equal(first.rss, second.rss);
  assert.match(first.home, /article-list list/);
  assert.match(second.home, /article-list cards/);
  assert.ok(second.home.includes(custom.settings.homeLabel));
  const pointer = await fs.readFile(path.join(output, "site.current.json"));
  await fs.writeFile(
    filename,
    JSON.stringify({ ...config, theme: { ...custom, apiVersion: 2 } }),
  );
  await assert.rejects(
    promisify(execFile)(
      process.execPath,
      [cli, "build", "--config", filename, "--json"],
      { cwd: root, windowsHide: true },
    ),
    (error) => {
      const failure = envelopeSchema.parse(JSON.parse(error.stdout));
      return (
        error.code === 2 &&
        failure.effect === "none" &&
        failure.diagnostics[0].code === "INVALID_CONFIG"
      );
    },
  );
  assert.deepEqual(
    await fs.readFile(path.join(output, "site.current.json")),
    pointer,
  );
  console.log(
    "themes: default → folio, stable routes, articles, assets, RSS, search and comments; incompatible theme kept the last build",
  );
}
await verifyThemeSwitch();

// Retain generated fixtures for diagnosis; never clean up an inferred user path.
console.log(`Artificial verification output: ${root}`);
