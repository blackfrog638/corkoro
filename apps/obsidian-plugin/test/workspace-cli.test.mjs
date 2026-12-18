import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { workspacePlugin } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test(
  "the installed workspace opts in, previews, commits locally and deselects with the real CLI",
  { timeout: 180_000 },
  async (t) => {
    const root = await realpath(
      await mkdtemp(path.join(os.tmpdir(), "corkoro-workspace-")),
    );
    const vault = path.join(root, "新 Vault");
    const { plugin, view } = await workspacePlugin(vault);
    t.after(async () => {
      await view.onClose();
      await plugin.stopPreview();
      await rm(root, { recursive: true, force: true });
    });
    Object.assign(plugin.settings, {
      nodePath: process.execPath,
      cliPath: fileURLToPath(
        new URL("../../../dist/tools/cli/src/main.js", import.meta.url),
      ),
    });
    view.render = () => {};
    plugin.app.vault.getFileByPath = (file) => ({
      path: file,
      stat: { mtime: 1 },
    });
    const filename = path.join(vault, plugin.settings.configPath);
    await mkdir(path.dirname(filename), { recursive: true });
    const config = JSON.parse(
      await readFile(
        new URL(
          "../../../tests/fixtures/vault/网站/corkoro.config.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    config.output.directory = "../../output";
    await writeFile(filename, JSON.stringify(config));
    const article = "文章.md";
    const body = "# Example\n\nworkspace-public-fixture";
    await writeFile(
      path.join(vault, article),
      "---\nblog_publish: true\n---\n" + body,
    );
    await writeFile(
      path.join(vault, "未选.md"),
      "# Private\n\nprivate-fixture",
    );
    view.session.open();
    await view.reloadBlog();
    assert.equal(view.session.selection, undefined);
    const entries = async () =>
      JSON.parse(await readFile(filename, "utf8")).publication.entries;
    assert.deepEqual(await entries(), []);
    plugin.settings.selectionScope = view.session.context.scope;
    await view.reloadBlog();
    const [entry] = await entries();
    assert.equal(entry.source, article);
    assert.equal(entry.publish, true);
    assert.equal((await entries()).length, 1);
    assert.match(await view.builds.check(), /可以构建/);
    await view.builds.plan();
    assert.equal(view.session.planData.buildable, true);
    assert.match(await view.builds.build(false, article), /预览已就绪/);
    const response = await fetch(view.builds.previewArticle);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /workspace-public-fixture/);
    const home = await fetch(plugin.preview.url);
    assert.doesNotMatch(await home.text(), /private-fixture|未选/);
    const previewUrl = plugin.preview.url;
    plugin.settings.previewPort = "65536";
    await assert.rejects(
      plugin.startPreview(plugin.settings, path.join(root, "output")),
      /本地预览端口/,
    );
    assert.equal(plugin.preview.url, previewUrl);
    plugin.settings.previewPort = new URL(previewUrl).port;
    const restarted = await plugin.startPreview(
      plugin.settings,
      path.join(root, "output"),
    );
    assert.equal(restarted.url, previewUrl);
    assert.equal((await fetch(restarted.url)).status, 200);
    await plugin.stopPreview();
    assert.equal(plugin.previewRunning, false);

    const repository = path.join(root, "本地博客");
    await mkdir(repository);
    const git = (...args) =>
      execFileSync("git", ["-C", repository, ...args], {
        encoding: "utf8",
        windowsHide: true,
        env: Object.fromEntries(
          Object.entries(process.env).filter(
            ([name]) => !name.toUpperCase().startsWith("GIT_"),
          ),
        ),
      }).trim();
    git("init", "-q", "-b", "draft");
    git("config", "--local", "user.name", "fixture");
    git("config", "--local", "user.email", "fixture@example.invalid");
    git("-c", "commit.gpgsign=false", "commit", "-qm", "base", "--allow-empty");
    git("branch", "blog");
    Object.assign(plugin.settings, {
      blogRepository: repository,
      publishBranch: "blog",
      remote: "https://github.com/example/fixture.git",
    });
    await view.builds.compare();
    const reviewed = view.session.comparison;
    assert.equal(reviewed.report.commit, git("rev-parse", "draft"));
    assert.ok(reviewed.report.add.includes("index.html"));
    const message = await view.publishing.commit(
      reviewed,
      plugin.settings.remote,
    );
    assert.match(message, /尚未推送/);
    const receipt = JSON.parse(plugin.settings.receipt);
    assert.equal(receipt.commit, git("rev-parse", "blog"));
    assert.equal(receipt.expected, git("rev-parse", "HEAD"));
    assert.notEqual(receipt.commit, receipt.expected);
    assert.equal(git("remote"), "");
    assert.equal(view.session.comparison, undefined);
    assert.match(git("show", "blog:index.html"), /文章|Example/);

    plugin.app.fileManager = {
      async processFrontMatter(file, update) {
        assert.equal(file.path, article);
        const properties = { blog_publish: true };
        update(properties);
        await writeFile(
          path.join(vault, file.path),
          "---\nblog_publish: " + properties.blog_publish + "\n---\n" + body,
        );
      },
    };
    await view.session.toggle(article, false);
    assert.deepEqual(await entries(), [{ ...entry, publish: false }]);
    assert.equal(view.session.planData, undefined);
    assert.equal(view.session.comparison, undefined);
    await assert.rejects(
      view.publishing.commit(reviewed, plugin.settings.remote),
      /重新核对/,
    );
    assert.equal(git("rev-parse", "blog"), receipt.commit);
  },
);
