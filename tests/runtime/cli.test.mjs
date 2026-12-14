import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  envelopeSchema,
  configSchema,
  parseJson,
} from "../../dist/packages/content-contract/src/index.js";
import {
  openTransaction,
  execute,
} from "../../dist/packages/publisher/src/index.js";
const repo = fileURLToPath(new URL("../../", import.meta.url));
const cli = path.join(repo, "dist/tools/cli/src/main.js");
async function sandbox(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "corkoro-runtime-"));
  assert.ok(path.isAbsolute(root));
  assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith("corkoro-runtime-"));
  const cleanup = [];
  t.after(async () => {
    for (const f of cleanup) await f();
    await fs.rm(root, { recursive: true, force: true });
  });
  const vault = path.join(root, "中文 Vault");
  await fs.cp(path.join(repo, "tests/fixtures/vault"), vault, {
    recursive: true,
  });
  return {
    root,
    vault,
    cleanup,
    config: path.join(vault, "网站", "main.json"),
    output: path.join(root, "output"),
  };
}
async function run(args, cwd = repo) {
  const child = spawn(process.execPath, [cli, ...args, "--json"], {
    cwd,
    windowsHide: true,
  });
  let stdout = "",
    stderr = "";
  child.stdout.setEncoding("utf8").on("data", (s) => (stdout += s));
  child.stderr.setEncoding("utf8").on("data", (s) => (stderr += s));
  const timer = setTimeout(() => child.kill(), 20000);
  const [code] = await once(child, "close");
  clearTimeout(timer);
  assert.equal(stderr, "");
  let value;
  try {
    value = JSON.parse(stdout);
  } catch {
    assert.fail(`Invalid JSON result: ${stdout}, exit ${code}`);
  }
  envelopeSchema.parse(value);
  assert.equal(value.exitCode, code);
  return value;
}
async function init(s) {
  return run([
    "init",
    "--source",
    s.vault,
    "--config",
    s.config,
    "--out-dir",
    s.output,
    "--format",
    "obsidian-markdown",
  ]);
}
async function notes(vault) {
  const values = {};
  async function walk(p) {
    for (const e of await fs.readdir(p, { withFileTypes: true })) {
      if (e.name === ".corkoro-state") continue;
      const full = path.join(p, e.name);
      if (e.isDirectory()) await walk(full);
      else if (/\.(md|svg|txt)$/.test(full))
        values[path.relative(vault, full)] = createHash("sha256")
          .update(await fs.readFile(full))
          .digest("hex");
    }
  }
  await walk(vault);
  return values;
}

test(
  "POSIX transaction slots follow native case and Unicode lookup",
  {
    skip: !["darwin", "linux"].includes(process.platform),
  },
  async (t) => {
    const s = await sandbox(t);
    const name = "Café.json";
    const target = path.join(s.root, name);
    await fs.writeFile(target, "{}");
    const aliases = ["café.json", name.normalize("NFD")];
    const same = await Promise.all(
      aliases.map(async (alias) => {
        try {
          return (
            (await fs.stat(path.join(s.root, alias))).ino ===
            (await fs.stat(target)).ino
          );
        } catch (error) {
          if (error.code === "ENOENT") return false;
          throw error;
        }
      }),
    );
    await fs.unlink(target); // Concurrent init must work before a target inode exists.
    const tx = await openTransaction(target);
    try {
      for (const [index, alias] of aliases.entries()) {
        const other = openTransaction(path.join(s.root, alias));
        if (same[index]) await assert.rejects(other, { code: "CONFIG_BUSY" });
        else await (await other).close();
      }
      await tx.commit(Buffer.from("{}"), null);
      assert.equal((await fs.stat(target)).mode & 0o077, 0);
    } finally {
      await tx.close();
    }
  },
);

test(
  "POSIX first-use lookup can only reuse a valid carrier and still takes the real lock",
  { skip: !["linux", "darwin"].includes(process.platform) },
  async (t) => {
    const s = await sandbox(t);
    const helper = path.join(
      repo,
      "dist/packages/publisher/native/posix-transaction.py",
    );
    // Reproduce APFS returning ENOENT to a competing creator. Everything
    // after that one syscall, including the other process's flock, is real.
    function probe(target, error = "ENOENT") {
      const output = execFileSync(
        "/usr/bin/python3",
        [
          "-I",
          "-c",
          `import errno, os, runpy, sys
from unittest.mock import patch
helper, name, error = sys.argv[1:]
original = os.open
def open_file(path, flags, *args, **kwargs):
    if path == name and flags & os.O_CREAT:
        if open_file.called:
            raise AssertionError("unexpected second creation attempt")
        open_file.called = True
        raise OSError(getattr(errno, error), "private path", name)
    return original(path, flags, *args, **kwargs)
open_file.called = False
with patch("os.open", open_file):
    runpy.run_path(helper, run_name="__main__")
assert open_file.called`,
          helper,
          path.basename(target),
          error,
        ],
        {
          input: JSON.stringify({ path: target }) + '\n{"action":"lock"}\n',
          encoding: "utf8",
        },
      );
      const replies = output
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      assert.equal(replies.length, 2);
      assert.deepEqual(replies[0], { status: "supported" });
      return replies[1];
    }
    const owner = await openTransaction(s.config);
    try {
      assert.deepEqual(probe(s.config), { code: "CONFIG_BUSY" });
    } finally {
      await owner.close();
    }
    assert.deepEqual(probe(s.config), { status: "ready" });
    for (const error of ["EIO", "EACCES", "ENOSPC", "ENOENT"]) {
      const target = error === "ENOENT" ? s.config + ".missing" : s.config;
      assert.deepEqual(probe(target, error), {
        code: "IO_ERROR",
        error,
        operation: "open-carrier",
      });
    }
    const slots = path.join(path.dirname(s.config), ".corkoro-state", "slots");
    const carrier = path.join(slots, path.basename(s.config));
    await fs.link(carrier, carrier + ".alias");
    assert.deepEqual(probe(s.config), { code: "UNSAFE_TRANSACTION_STATE" });
    assert.deepEqual((await fs.readdir(slots)).sort(), [
      "main.json",
      "main.json.alias",
    ]);
    await assert.rejects(fs.stat(s.config), { code: "ENOENT" });
  },
);

test(
  "POSIX detects replacement of the locked parent before commit",
  {
    skip: !["darwin", "linux"].includes(process.platform),
  },
  async (t) => {
    const s = await sandbox(t);
    const tx = await openTransaction(s.config);
    const dir = path.dirname(s.config);
    try {
      await fs.rename(dir, dir + "-moved");
      await fs.mkdir(dir);
      await assert.rejects(tx.commit(Buffer.from("{}"), null), {
        code: "UNSAFE_TRANSACTION_STATE",
      });
      await assert.rejects(fs.stat(s.config), { code: "ENOENT" });
    } finally {
      await tx.close();
    }
  },
);

test(
  "an unsupported Linux tmpfs is rejected before creating transaction metadata",
  {
    skip: process.platform !== "linux",
  },
  async (t) => {
    const dir = await fs.mkdtemp("/dev/shm/corkoro-fstype-");
    t.after(() => fs.rmdir(dir));
    await assert.rejects(openTransaction(path.join(dir, "config.json")), {
      code: "TRANSACTION_UNSUPPORTED",
    });
    assert.deepEqual(await fs.readdir(dir), []);
  },
);

test(
  "output isolation follows native directory aliases on APFS",
  {
    skip: process.platform !== "darwin",
  },
  async (t) => {
    const s = await sandbox(t);
    const alias = path.join(s.root, "中文 VAULT");
    const config = path.join(s.vault, "网站/selected.config.json");
    const value = JSON.parse(await fs.readFile(config, "utf8"));
    value.output.directory = path.join(alias, "output");
    await fs.writeFile(config, JSON.stringify(value));
    const aliasesVault = await fs.stat(alias).then(
      () => true,
      (error) => {
        if (error.code === "ENOENT") return false;
        throw error;
      },
    );
    const result = await run(["check", "--config", config]);
    assert.equal(result.exitCode, aliasesVault ? 3 : 0);
    if (aliasesVault)
      assert.ok(
        result.diagnostics.some((entry) => entry.code === "PATH_OUT_OF_SCOPE"),
      );
  },
);

test("strict runtime schema rejects duplicates, unknown fields and page/article identity collisions", async () => {
  assert.throws(() => parseJson(Buffer.from('{"x":1,"\\u0078":2}')));
  assert.throws(() => parseJson(Buffer.from('{"x":1,}')));
  assert.throws(() => parseJson(Buffer.from([0xff])));
  const c = JSON.parse(
    await fs.readFile(
      path.join(repo, "tests/fixtures/vault/网站/selected.config.json"),
      "utf8",
    ),
  );
  assert.ok(configSchema.safeParse(c).success);
  assert.equal(configSchema.safeParse({ ...c, extra: true }).success, false);
  c.site.pages[0].id = c.publication.entries[0].id;
  assert.equal(configSchema.safeParse(c).success, false);
});

test("argument errors and planned commands do not touch nonexistent config", async () => {
  for (const args of [
    ["check", "--config", "missing", "--config", "other"],
    ["inspect", "--source", ".", "--format", "guess"],
    ["content", "add", "a.md", "--config", "missing"],
    ["check", "--config", "missing", "extra"],
    [
      "status",
      "--repo",
      "owner/..",
      "--branch",
      "gh-pages",
      "--expected",
      "a".repeat(40),
    ],
    [
      "status",
      "--repo",
      "owner/blog",
      "--branch",
      "gh-pages",
      "--expected",
      "abc",
    ],
  ]) {
    const r = await run(args);
    assert.equal(r.exitCode, 2);
    assert.equal(r.effect, "none");
  }
  const r = await run(["comments", "--config", "missing"]);
  assert.equal(r.diagnostics[0].code, "UNSUPPORTED_COMMAND");
});

test("inspection reports hints without selecting content or exposing note text", async (t) => {
  const s = await sandbox(t),
    before = await notes(s.vault);
  const r = await run([
    "inspect",
    "--source",
    s.vault,
    "--format",
    "obsidian-markdown",
  ]);
  assert.equal(r.exitCode, 0);
  assert.equal(r.data.complete, true);
  assert.equal(
    r.data.inventory.find((x) => x.source === "文章/标记候选.md").publishHint,
    true,
  );
  assert.equal(JSON.stringify(r).includes("这是人工"), false);
  assert.deepEqual(await notes(s.vault), before);
  await fs.writeFile(
    path.join(s.vault, "bad.md"),
    "---\npublish: true\npublish: false\n---\ntext",
  );
  const bad = await run([
    "inspect",
    "--source",
    s.vault,
    "--format",
    "markdown",
  ]);
  assert.equal(bad.exitCode, 3);
  assert.equal(bad.data.complete, false);
});

test("read-only CLI preserves the Vault and selection across working directories", async (t) => {
  const s = await sandbox(t);
  const config = (name) => path.join(s.vault, "网站", name + ".config.json");
  for (const name of ["selected", "blocked", "corkoro"]) {
    const value = JSON.parse(await fs.readFile(config(name), "utf8"));
    value.output.directory = "../../output";
    await fs.writeFile(config(name), JSON.stringify(value));
  }
  async function inventory() {
    const entries = {};
    for (const name of await fs.readdir(s.vault, { recursive: true })) {
      const file = path.join(s.vault, name);
      const stat = await fs.lstat(file);
      entries[name] = stat.isDirectory()
        ? "directory"
        : createHash("sha256")
            .update(await fs.readFile(file))
            .digest("hex");
    }
    return entries;
  }
  const before = await inventory();
  async function read(args, exitCode = 0) {
    const result = await run(args, s.root);
    assert.deepEqual(await run(args, os.tmpdir()), result);
    assert.equal(result.exitCode, exitCode);
    assert.equal(result.effect, "none");
    return result;
  }
  const selected = ["--config", config("selected")];
  const scan = await read([
    "inspect",
    "--source",
    s.vault,
    "--format",
    "obsidian-markdown",
  ]);
  assert.ok(
    scan.data.inventory.some(
      (x) => x.source === "文章/标记候选.md" && x.publishHint,
    ),
  );
  const list = await read(["content", "list", ...selected]);
  const ids = ["fixture-first", "fixture-related"];
  assert.deepEqual(
    list.data.entries.map((entry) => entry.id),
    ids,
  );
  const check = await read(["check", ...selected]);
  assert.equal(check.data.complete, true);
  assert.equal(check.data.buildable, true);
  const plan = await read(["plan", ...selected]);
  assert.deepEqual(
    plan.data.articles.map((entry) => entry.id),
    ids,
  );
  assert.deepEqual(
    plan.data.pages.map((p) => [p.id, p.route]),
    [["page-about", "/about/"]],
  );
  assert.deepEqual(
    plan.data.assets.map((a) => a.path),
    ["diagram.svg", "avatar.svg"],
  );
  assert.equal(plan.data.assets[0].reasons[0].fromId, "fixture-first");
  assert.equal(plan.data.assets[1].reasons[0].field, "/site/profile/avatar");
  const empty = await read(["plan", "--config", config("corkoro")]);
  assert.equal(empty.data.buildable, false);
  const blocked = await read(["plan", "--config", config("blocked")], 3);
  assert.equal(blocked.data.buildable, false);
  assert.deepEqual(
    blocked.data.blockedReferences.map((r) => r.code),
    ["UNPUBLISHED_TARGET", "UNPUBLISHED_EMBED", "UNPUBLISHED_EMBED"],
  );
  const missing = await run(["plan", "--config", path.join(s.root, "missing")]);
  assert.equal(missing.exitCode, 4);
  assert.equal(missing.diagnostics[0].code, "CONFIG_NOT_FOUND");
  assert.deepEqual(await inventory(), before);
  await assert.rejects(fs.stat(s.output), { code: "ENOENT" });
});

test(
  "unsupported platforms reject config initialization before writing",
  {
    skip: ["win32", "linux", "darwin"].includes(process.platform),
  },
  async (t) => {
    const s = await sandbox(t);
    const result = await init(s);
    assert.equal(result.exitCode, 4);
    assert.equal(result.effect, "none");
    assert.equal(result.diagnostics[0].code, "TRANSACTION_UNSUPPORTED");
    await assert.rejects(fs.stat(s.config), { code: "ENOENT" });
    await assert.rejects(
      fs.stat(path.join(path.dirname(s.config), ".corkoro-state")),
      { code: "ENOENT" },
    );
  },
);

test("Configuration lifecycle: empty init, stable IDs, idempotence, missing-source remove, profile preservation", async (t) => {
  const s = await sandbox(t),
    before = await notes(s.vault);
  assert.equal((await init(s)).effect, "committed");
  assert.equal((await init(s)).diagnostics[0].code, "CONFIG_EXISTS");
  let c = JSON.parse(await fs.readFile(s.config, "utf8"));
  c.site.profile = { name: "  作者  ", bio: "资料", socials: [] };
  c.site.friends = [{ name: "friend", url: "https://example.org" }];
  c.theme.settings.accentColor = "#abcdef";
  await fs.writeFile(s.config, JSON.stringify(c));
  const args = [
    "content",
    "add",
    "文章/起步.md",
    "--slug",
    "first",
    "--config",
    s.config,
  ];
  const first = await run(args);
  assert.equal(first.exitCode, 0);
  const id = first.data.entry.id;
  assert.match(id, /^[a-f0-9-]{36}$/);
  const bytes = await fs.readFile(s.config);
  const again = await run(args);
  assert.equal(again.data.changed, false);
  assert.deepEqual(await fs.readFile(s.config), bytes);
  const after = JSON.parse(bytes);
  assert.deepEqual(after.site, c.site);
  assert.deepEqual(after.theme, c.theme);
  const check = await run(["check", "--config", s.config], os.tmpdir());
  assert.equal(check.exitCode, 3);
  assert.equal(check.data.buildable, false);
  assert.deepEqual(check.data.failedChecks, ["references"]);
  assert.deepEqual(check.data.unperformedChecks, []);
  assert.equal(
    (await run(["content", "remove", id, "--config", s.config])).data.changed,
    true,
  );
  assert.equal((await run(args)).data.entry.id, id);
  assert.deepEqual(await notes(s.vault), before);
  await fs.unlink(path.join(s.vault, "文章/起步.md"));
  assert.equal((await run(["check", "--config", s.config])).exitCode, 3);
  assert.equal(
    (await run(["content", "list", "--config", s.config])).exitCode,
    0,
  );
  assert.equal(
    (await run(["content", "remove", id, "--config", s.config])).exitCode,
    0,
  );
  assert.equal(
    (await run(["content", "remove", id, "--config", s.config])).data.changed,
    false,
  );
});

test("empty and site-only check distinguish false from ready, output overlap is rejected", async (t) => {
  const s = await sandbox(t);
  assert.equal((await init(s)).exitCode, 0);
  assert.equal(
    (await run(["check", "--config", s.config])).data.buildable,
    false,
  );
  const c = JSON.parse(await fs.readFile(s.config, "utf8"));
  c.site.profile = { name: "a", bio: "b", socials: [] };
  await fs.writeFile(s.config, JSON.stringify(c));
  assert.equal(
    (await run(["check", "--config", s.config])).data.buildable,
    true,
  );
  c.output.directory = s.vault;
  await fs.writeFile(s.config, JSON.stringify(c));
  assert.equal(
    (await run(["check", "--config", s.config])).diagnostics[0].code,
    "PATH_OUT_OF_SCOPE",
  );
});

test("source aliases, reserved routes and unsafe state fail without config modification", async (t) => {
  const s = await sandbox(t);
  await init(s);
  const bytes = await fs.readFile(s.config);
  const bad = await run([
    "content",
    "add",
    "../private.md",
    "--slug",
    "oops",
    "--config",
    s.config,
  ]);
  assert.equal(bad.exitCode, 2);
  const reserved = await run([
    "content",
    "add",
    "文章/起步.md",
    "--slug",
    "friends",
    "--config",
    s.config,
  ]);
  assert.equal(reserved.diagnostics[0].code, "DUPLICATE_ROUTE");
  assert.deepEqual(await fs.readFile(s.config), bytes);
  await run([
    "content",
    "add",
    "文章/起步.md",
    "--slug",
    "first",
    "--config",
    s.config,
  ]);
  await fs.link(
    path.join(s.vault, "文章/起步.md"),
    path.join(s.vault, "alias.md"),
  );
  assert.equal(
    (
      await run([
        "content",
        "add",
        "alias.md",
        "--slug",
        "alias",
        "--config",
        s.config,
      ])
    ).diagnostics[0].code,
    "ENTRY_CONFLICT",
  );
  await fs.writeFile(
    path.join(path.dirname(s.config), ".corkoro-state", "marker.json"),
    "{}",
  );
  assert.equal(
    (await run(["content", "remove", "missing", "--config", s.config]))
      .diagnostics[0].code,
    "UNSAFE_TRANSACTION_STATE",
  );
});

test("real process lock contention and owner termination release the stable lock", async (t) => {
  const s = await sandbox(t);
  await init(s);
  const worker = path.join(s.root, "holder.mjs");
  const moduleUrl = new URL(
    "../../dist/packages/publisher/src/index.js",
    import.meta.url,
  ).href;
  await fs.writeFile(
    worker,
    `import {openTransaction} from ${JSON.stringify(moduleUrl)};await openTransaction(process.argv[2]);console.log('ready');setInterval(()=>{},1000);`,
  );
  const child = spawn(process.execPath, [worker, s.config], {
    windowsHide: true,
  });
  s.cleanup.push(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "close");
    }
  });
  await once(child.stdout, "data");
  const blocked = await run([
    "content",
    "remove",
    "missing",
    "--config",
    s.config,
  ]);
  assert.equal(blocked.diagnostics[0].code, "CONFIG_BUSY");
  child.kill();
  await once(child, "close");
  // Parent pipe closure releases the helper's lock asynchronously; retry only in this test client.
  let next;
  for (let i = 0; i < 20; i++) {
    next = await run(["content", "remove", "missing", "--config", s.config]);
    if (next.diagnostics[0].code !== "CONFIG_BUSY") break;
  }
  assert.equal(next.diagnostics[0].code, "UNKNOWN_ID");
});

test("configuration conflict, precommit cancellation and absent-only creation preserve state", async (t) => {
  const s = await sandbox(t);
  await init(s);
  let tx = await openTransaction(s.config);
  const before = await fs.readFile(s.config);
  await fs.writeFile(s.config, Buffer.concat([before, Buffer.from(" ")]));
  await assert.rejects(
    tx.commit(
      before,
      "sha256:" + createHash("sha256").update(before).digest("hex"),
    ),
    (e) => e.code === "CONFIG_CHANGED",
  );
  const controller = new AbortController();
  tx = await openTransaction(s.config, controller.signal);
  controller.abort();
  await assert.rejects(tx.commit(before, null), (e) => e.code === "CANCELLED");
  const orphan = path.join(
    path.dirname(s.config),
    ".corkoro-state",
    "orphan.tmp",
  );
  await fs.writeFile(orphan, "keep");
  const r = await run(["content", "remove", "missing", "--config", s.config]);
  assert.equal(
    r.diagnostics.some((d) => d.code === "CLEANUP_PENDING"),
    true,
  );
  assert.equal(await fs.readFile(orphan, "utf8"), "keep");
});

test("simultaneous initializers never overwrite each other", async (t) => {
  // APFS first-use races can depend on the order of the native lookups.
  // Every trial runs with a fresh directory and must pass independently.
  const rounds = process.platform === "darwin" ? 16 : 1;
  for (let i = 0; i < rounds; i++) await checkConcurrentInit(t);
});

async function checkConcurrentInit(t) {
  const s = await sandbox(t);
  const results = await Promise.all([init(s), init(s)]);
  assert.equal(results.filter((r) => r.effect === "committed").length, 1);
  assert.equal(results.filter((r) => r.exitCode === 4).length, 1);
  assert.ok(
    results
      .filter((r) => r.exitCode === 4)
      .every((r) =>
        ["CONFIG_BUSY", "CONFIG_EXISTS"].includes(r.diagnostics[0].code),
      ),
    JSON.stringify(results.map((r) => r.diagnostics)),
  );
  assert.equal(
    (await run(["content", "list", "--config", s.config])).data.entries.length,
    0,
  );
}

test("competing staged initializers install one marker and commit only the winner's config", async (t) => {
  const s = await sandbox(t);
  const parent = path.dirname(s.config);
  const writers = 5;
  const ready = Promise.withResolvers();
  const locking = Promise.withResolvers();
  let staged = 0;
  let installed = 0;
  // Hold each writer after observing a missing state directory. All of them
  // must now try to install their own marker, regardless of process timing.
  const open = fs.open;
  t.mock.method(fs, "open", async (file, ...args) => {
    if (path.basename(file) === "marker.json" && args[0] === "wx") {
      if (++staged === writers) ready.resolve();
      await ready.promise;
    }
    return open(file, ...args);
  });
  // Also race first use of the native lock carrier instead of letting one
  // process create it while the other processes are still staging markers.
  const readFile = fs.readFile;
  t.mock.method(fs, "readFile", async (file, ...args) => {
    const bytes = await readFile(file, ...args);
    if (path.basename(file) === "marker.json") {
      if (++installed === writers) locking.resolve();
      await locking.promise;
    }
    return bytes;
  });
  const outputs = Array.from({ length: writers }, (_, i) =>
    path.join(s.root, "out-" + i),
  );
  const results = await Promise.all(
    outputs.map((outDir) =>
      execute({
        command: "init",
        source: s.vault,
        config: s.config,
        outDir,
        format: "obsidian-markdown",
      })
        // A preflight error must not strand the other writers at the barrier.
        .finally(() => {
          ready.resolve();
          locking.resolve();
        }),
    ),
  );
  const detail = JSON.stringify(results.map((r) => r.diagnostics));
  assert.equal(staged, writers, detail);
  assert.equal(installed, writers, detail);
  const winner = results.findIndex((r) => r.effect === "committed");
  assert.notEqual(winner, -1, detail);
  for (const [i, result] of results.entries()) {
    if (i === winner) {
      assert.equal(result.exitCode, 0, detail);
      continue;
    }
    assert.equal(result.effect, "none", detail);
    assert.equal(result.exitCode, 4, detail);
    assert.ok(
      ["CONFIG_BUSY", "CONFIG_EXISTS"].includes(result.diagnostics[0].code),
      detail,
    );
  }
  const config = configSchema.parse(parseJson(await fs.readFile(s.config)));
  assert.equal(path.resolve(parent, config.output.directory), outputs[winner]);
  assert.deepEqual(config.publication.entries, []);
  assert.ok(
    !(await fs.readdir(parent)).some((name) =>
      name.startsWith(".corkoro-init-"),
    ),
  );
});

test("init refuses a pre-existing unmarked state directory", async (t) => {
  const s = await sandbox(t);
  const state = path.join(path.dirname(s.config), ".corkoro-state");
  await fs.mkdir(state);
  const result = await init(s);
  assert.equal(result.effect, "none");
  assert.equal(result.diagnostics[0].code, "UNSAFE_TRANSACTION_STATE");
  assert.deepEqual(await fs.readdir(state), []);
});

test("another initializer can commit while the first prepares its marker", async (t) => {
  const s = await sandbox(t);
  const staged = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const open = fs.open;
  fs.open = async (file, ...args) => {
    if (path.basename(file) === "marker.json" && args[0] === "wx") {
      staged.resolve();
      await resume.promise;
    }
    return open(file, ...args);
  };
  const preparing = openTransaction(s.config);
  try {
    await Promise.race([
      staged.promise,
      preparing.then(() => assert.fail("marker was not staged")),
    ]);
    const result = await init(s);
    assert.equal(result.effect, "committed");
  } finally {
    fs.open = open;
    resume.resolve();
    await (await preparing).close();
  }
  const names = await fs.readdir(path.dirname(s.config));
  assert.ok(!names.some((name) => name.startsWith(".corkoro-init-")));
});

test(
  "POSIX updates preserve shared access and private configs stay private",
  {
    skip: !["linux", "darwin"].includes(process.platform),
  },
  async (t) => {
    const s = await sandbox(t);
    assert.equal((await init(s)).exitCode, 0);
    assert.equal((await fs.stat(s.config)).mode & 0o777, 0o600);
    await fs.chmod(s.config, 0o640);
    const aclKey = "system.posix_acl_access";
    if (process.platform === "linux") {
      // Grant a named uid read access. chmod alone cannot recreate this entry.
      execFileSync("/usr/bin/python3", [
        "-I",
        "-c",
        "import os,struct,sys; entries=[(1,6,-1),(2,4,12345),(4,0,-1),(16,4,-1),(32,0,-1)]; os.setxattr(sys.argv[1],sys.argv[2],struct.pack('<I',2)+b''.join(struct.pack('<HHi',*e) for e in entries))",
        s.config,
        aclKey,
      ]);
    } else {
      execFileSync("/bin/chmod", ["+a", "everyone allow readattr", s.config]);
    }
    const readAcl = () =>
      process.platform === "linux"
        ? execFileSync(
            "/usr/bin/python3",
            [
              "-I",
              "-c",
              "import os,sys; print(os.getxattr(sys.argv[1],sys.argv[2]).hex())",
              s.config,
              aclKey,
            ],
            { encoding: "utf8" },
          )
        : execFileSync("/bin/ls", ["-lde", s.config], { encoding: "utf8" })
            .split("\n")
            .slice(1)
            .join("\n");
    const acl = readAcl();
    assert.ok(acl.trim());
    const before = await fs.stat(s.config);
    const result = await run([
      "content",
      "add",
      "文章/起步.md",
      "--slug",
      "first",
      "--config",
      s.config,
    ]);
    assert.equal(result.effect, "committed");
    const after = await fs.stat(s.config);
    assert.equal(readAcl(), acl);
    assert.deepEqual(
      [after.mode, after.uid, after.gid],
      [before.mode, before.uid, before.gid],
    );
  },
);

test(
  "missing findmnt reports an unsupported environment before metadata creation",
  {
    skip: process.platform !== "linux",
  },
  async (t) => {
    const s = await sandbox(t);
    const helper = path.join(
      repo,
      "dist/packages/publisher/native/posix-transaction.py",
    );
    const output = execFileSync(
      "/usr/bin/python3",
      [
        "-I",
        "-c",
        "import runpy, sys; from unittest.mock import patch\nwith patch('subprocess.check_output', side_effect=FileNotFoundError('findmnt')):\n runpy.run_path(sys.argv[1], run_name='__main__')",
        helper,
      ],
      { input: JSON.stringify({ path: s.config }) + "\n", encoding: "utf8" },
    );
    assert.deepEqual(JSON.parse(output), { code: "TRANSACTION_UNSUPPORTED" });
    await assert.rejects(
      fs.stat(path.join(path.dirname(s.config), ".corkoro-state")),
      { code: "ENOENT" },
    );
  },
);

test("lost response after a real commit can be retried without changing identity", async (t) => {
  const s = await sandbox(t);
  await init(s);
  const worker = path.join(s.root, "no-response.mjs");
  const moduleUrl = new URL(
    "../../dist/packages/publisher/src/index.js",
    import.meta.url,
  ).href;
  const request = {
    command: "content add",
    target: "文章/起步.md",
    slug: "first",
    config: s.config,
  };
  await fs.writeFile(
    worker,
    `import {execute} from ${JSON.stringify(moduleUrl)};const r=await execute(${JSON.stringify(request)});process.exit(r.effect==='committed'?9:10);`,
  );
  const child = spawn(process.execPath, [worker], { windowsHide: true });
  const [status] = await once(child, "close");
  assert.equal(status, 9);
  const before = await fs.readFile(s.config);
  const r = await run([
    "content",
    "add",
    "文章/起步.md",
    "--slug",
    "first",
    "--config",
    s.config,
  ]);
  assert.equal(r.data.changed, false);
  assert.deepEqual(await fs.readFile(s.config), before);
});

test("junction escape and config disguised as Markdown are blocked by path checks", async (t) => {
  const s = await sandbox(t);
  await init(s);
  const external = path.join(s.root, "outside");
  await fs.mkdir(external);
  await fs.writeFile(path.join(external, "secret.md"), "fixture only");
  await fs.symlink(external, path.join(s.vault, "escaped"), "junction");
  assert.equal(
    (
      await run([
        "content",
        "add",
        "escaped/secret.md",
        "--slug",
        "escape",
        "--config",
        s.config,
      ])
    ).diagnostics[0].code,
    "PATH_OUT_OF_SCOPE",
  );
  let c = JSON.parse(await fs.readFile(s.config, "utf8"));
  c.publication.entries = [
    {
      source: "alias.md",
      id: "config-alias",
      slug: "config-alias",
      publish: true,
    },
  ];
  await fs.writeFile(s.config, JSON.stringify(c));
  await fs.link(s.config, path.join(s.vault, "alias.md"));
  assert.equal(
    (await run(["check", "--config", s.config])).diagnostics[0].code,
    "PATH_OUT_OF_SCOPE",
  );
});

test("explicit property sync is atomic, scoped and preserves identity", async (t) => {
  const s = await sandbox(t);
  await init(s);
  const root = await fs.realpath(s.vault);
  const put = (name, flag) =>
    fs.writeFile(
      path.join(root, name),
      flag === null ? "正文" : "---\n选文: " + flag + "\n---\n正文",
    );
  const config = JSON.parse(await fs.readFile(s.config, "utf8"));
  config.site.pages.push({
    source: "../页面.md",
    id: "about",
    route: "/about/",
    publish: true,
  });
  config.site.profile = { name: "示例", bio: "简介", socials: [] };
  config.site.friends = [{ name: "链接", url: "https://example.org" }];
  await fs.writeFile(s.config, JSON.stringify(config));
  await put("页面.md", "true");
  await put("一.md", "true");
  await put("search.md", "true");
  await put("未选.md", null);
  const list = () => run(["content", "list", "--config", s.config]);
  const version = (await list()).configVersion;
  const sync = async (v, dir = root) =>
    run(
      [
        "content",
        "sync",
        "选文",
        "--version",
        v ?? (await list()).configVersion,
        "--source",
        dir,
        "--config",
        s.config,
      ],
      s.root,
    );
  const before = await notes(root);
  assert.equal((await sync(version, s.root)).ok, false);
  const first = await sync(version);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.data.entries.length, 2);
  assert.equal(first.data.sources.includes("页面.md"), false);
  assert.notEqual(
    first.data.entries.find((e) => e.source === "search.md").slug,
    "search",
  );
  assert.deepEqual(await notes(root), before);
  assert.equal((await sync(version)).ok, false);
  assert.equal((await sync()).effect, "none");
  await put("一.md", "false");
  await put("search.md", '"true"');
  const failed = await sync();
  assert.equal(failed.ok, false);
  assert.match(JSON.stringify(failed.diagnostics), /search.md/);
  assert.equal((await list()).configVersion, first.configVersion);
  await put("search.md", null);
  const empty = await sync();
  assert.equal(
    empty.data.entries.some((e) => e.publish),
    false,
  );
  const plan = await run(["plan", "--config", s.config]);
  assert.equal(plan.data.articles.length, 0);
  assert.equal(plan.data.pages.length, 1);
  await put("一.md", "true");
  await put("search.md", "true");
  assert.deepEqual((await sync()).data.entries, first.data.entries);
  const final = JSON.parse(await fs.readFile(s.config, "utf8"));
  assert.deepEqual(final.site, config.site);
  assert.deepEqual(final.theme, config.theme);
  final.site.taxonomy = { slug: "网址" };
  await fs.writeFile(s.config, JSON.stringify(final));
  await put("一.md", "true\n网址: search");
  assert.equal((await sync()).ok, false);
  await put("一.md", "true\n网址: custom");
  const custom = (await sync()).data.entries.find((e) => e.source === "一.md");
  const previous = first.data.entries.find((e) => e.source === "一.md");
  assert.equal(custom.id, previous.id);
  assert.equal(custom.slug, "custom");
  previous.slug = "custom";
  await fs.rename(path.join(root, "一.md"), path.join(root, "改名.md"));
  const renamed = await sync();
  assert.equal(renamed.ok, false);
  assert.equal(renamed.effect, "none");
  assert.deepEqual((await list()).data.entries, first.data.entries);
});

test("site editor checks version and preserves publication, pages and service settings", async (t) => {
  const s = await sandbox(t);
  await init(s);
  const c = JSON.parse(await fs.readFile(s.config, "utf8"));
  c.site.commentsOrigin = "https://comments.example";
  c.site.pages = [
    { id: "about", source: "../关于.md", route: "/about/", publish: true },
  ];
  c.publication.entries = [
    { source: "文章.md", slug: "story", publish: false, id: "story" },
  ];
  await fs.writeFile(s.config, JSON.stringify(c));
  const version = (await run(["content", "list", "--config", s.config]))
    .configVersion;
  const input = {
    title: "我的网站",
    address: { origin: "https://example.org", base: "/notes/" },
    profile: { name: "小明", bio: "作者", avatar: "../头像.png", socials: [] },
    friends: [{ name: "朋友", url: "https://example.net" }],
    theme: { colorMode: "dark", accentColor: "#2563eb" },
  };
  const save = (value, rev = version) =>
    run(
      [
        "content",
        "site",
        JSON.stringify(value),
        "--config",
        s.config,
        "--version",
        rev,
      ],
      s.root,
    );
  assert.equal(
    (await save({ ...input, publication: { entries: [] } })).exitCode,
    2,
  );
  const result = await save(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal((await save(input)).exitCode, 4);
  const updated = JSON.parse(await fs.readFile(s.config, "utf8"));
  assert.deepEqual(updated, {
    ...c,
    site: {
      ...c.site,
      title: input.title,
      address: input.address,
      profile: input.profile,
      friends: input.friends,
    },
    theme: { ...c.theme, settings: input.theme },
  });
  assert.equal((await save(input, result.configVersion)).data.changed, false);
  const theme = {
    name: "folio",
    apiVersion: 1,
    settings: {
      ...input.theme,
      articleLayout: "cards",
      contentWidth: 720,
      homeLabel: "作者文集",
    },
  };
  const read = async () => JSON.parse(await fs.readFile(s.config, "utf8"));
  const switchTo = { ...input, theme };
  const invalid = await save(
    { ...input, theme: { ...theme, apiVersion: 2 } },
    result.configVersion,
  );
  assert.equal(invalid.exitCode, 2);
  assert.deepEqual(await read(), updated);
  const switched = await save(switchTo, result.configVersion);
  assert.equal(switched.ok, true, JSON.stringify(switched));
  assert.deepEqual(await read(), { ...updated, theme });
  assert.equal((await save(switchTo, switched.configVersion)).effect, "none");
  assert.equal(
    (await save(input, result.configVersion)).diagnostics[0].code,
    "CONFIG_CHANGED",
  );
  // Editing site data using the pre-0.13 shape must not reset a custom theme.
  const colors = { colorMode: "system", accentColor: "#ABCDEF" };
  const legacy = await save(
    { ...input, title: "新名称", theme: colors },
    switched.configVersion,
  );
  assert.equal(legacy.ok, true);
  const expected = { ...theme, settings: { ...theme.settings, ...colors } };
  assert.deepEqual((await read()).theme, expected);
  assert.equal(
    (
      await run([
        "content",
        "add",
        "文章/起步.md",
        "--slug",
        "first",
        "--id",
        "first",
        "--config",
        s.config,
      ])
    ).ok,
    true,
  );
  assert.deepEqual((await read()).theme, expected);
  assert.equal(
    (await run(["content", "remove", "first", "--config", s.config])).ok,
    true,
  );
  assert.deepEqual((await read()).theme, expected);
});
