import { execFileSync } from "node:child_process";
import path from "node:path";
import { createHash } from "node:crypto";
import { devNull } from "node:os";
import { Failure } from "../../../packages/publisher/src/errors.js";
import {
  sealDeployment,
  type DeploymentSnapshot,
} from "../../../packages/content-contract/src/deployment.js";

export function repositoryGit(
  repository: string,
  options: { index?: string; localOnly?: boolean } = {},
) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.toUpperCase().startsWith("GIT_"),
    ),
  );
  if (options.index) env.GIT_INDEX_FILE = options.index;
  if (options.localOnly) {
    env.GIT_NO_LAZY_FETCH = "1";
    env.GIT_ALLOW_PROTOCOL = "";
  }
  return (args: string[], input?: Buffer) => {
    try {
      return execFileSync(
        "git",
        [
          "--no-replace-objects",
          "-c",
          "core.hooksPath=" + devNull,
          "-C",
          path.resolve(repository),
          ...args,
        ],
        {
          input,
          env,
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
          maxBuffer: 64 * 1024 * 1024,
        },
      );
    } catch {
      throw new Failure(
        "GIT_OPERATION_FAILED",
        4,
        "Git operation failed: " + args[0],
      );
    }
  };
}
// A Git tree can also contain hand-maintained files. Recover only a snapshot
// whose bytes reproduce the deployment digest recorded by Corkoro.
function previousFiles(git: ReturnType<typeof repositoryGit>, commit: string) {
  const owned = new Map<string, string>();
  const previous = git([
    "log",
    "--first-parent",
    "-1",
    "--format=%H",
    "--grep=^Corkoro site sha256:[0-9a-f]\\{64\\}$",
    commit,
  ])
    .toString()
    .trim();
  if (!previous) return owned;
  const subject = git(["show", "-s", "--format=%s", previous])
    .toString()
    .trim();
  const body = git(["show", "-s", "--format=%b", previous]).toString().trim();
  let paths: string[], buildId: string, base: string;
  if (body.startsWith("Corkoro files ")) {
    const record = JSON.parse(body.slice("Corkoro files ".length));
    ({ paths, buildId, base } = record);
  } else {
    // Earlier releases recorded only the digest. Try the files written by
    // that deployment and require the same digest before accepting them.
    paths = git([
      "diff-tree",
      "--no-commit-id",
      "--name-only",
      "--no-renames",
      "--diff-filter=AM",
      "-r",
      "-z",
      previous,
    ])
      .toString()
      .split("\0")
      .filter(Boolean);
    if (!paths.includes("index.html") || !paths.includes("content.bundle.json"))
      return owned;
    const bundle = JSON.parse(
      git(["show", previous + ":content.bundle.json"]).toString(),
    );
    buildId = bundle.buildId;
    base = bundle.manifest?.site?.address?.base ?? "/";
  }
  const files = paths.map((name) => {
    const oid = git(["rev-parse", "--verify", previous + ":" + name])
      .toString()
      .trim();
    const bytes = git(["cat-file", "blob", oid]);
    owned.set(name, oid);
    return {
      path: name,
      hash: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
      base64: bytes.toString("base64"),
    };
  });
  const verified = sealDeployment({
    format: "corkoro-deployment",
    schemaVersion: 1,
    base,
    buildId,
    files,
  });
  return subject === "Corkoro site " + verified.deploymentId
    ? owned
    : new Map<string, string>();
}
export function compare(
  snapshot: DeploymentSnapshot,
  repository: string,
  branch: string,
) {
  const git = repositoryGit(repository, { localOnly: true });
  const ref = "refs/heads/" + branch;
  git(["check-ref-format", ref]);
  const commit = git(["show-ref", "--verify", "--hash", "--", ref])
    .toString()
    .trim();
  return compareCommit(snapshot, git, branch, commit);
}

export function compareCommit(
  snapshot: DeploymentSnapshot,
  git: ReturnType<typeof repositoryGit>,
  branch: string,
  commit: string,
) {
  const records = new TextDecoder("utf-8", { fatal: true })
    .decode(git(["ls-tree", "-r", "-t", "-z", "--full-tree", commit]))
    .split("\0")
    .filter(Boolean);
  const tree = new Map<string, { mode: string; oid: string }>();
  for (const record of records) {
    const tab = record.indexOf("\t");
    const [mode, , oid] = record.slice(0, tab).split(" ");
    if (!mode || !oid) throw new Failure("INVALID_GIT_TREE", 4);
    tree.set(record.slice(tab + 1), { mode, oid });
  }
  const result = {
    branch,
    commit,
    deploymentId: snapshot.deploymentId,
    add: [] as string[],
    update: [] as string[],
    unchanged: [] as string[],
    remove: [] as string[],
    preserve: [] as string[],
    conflict: [] as string[],
  };
  const incoming = new Set(snapshot.files.map((f) => f.path));
  const absent = [...tree].filter(
    ([name, entry]) => entry.mode !== "040000" && !incoming.has(name),
  );
  const prior = absent.length
    ? previousFiles(git, commit)
    : new Map<string, string>();
  for (const [name, entry] of absent) {
    if (
      !prior.has(name) ||
      name.split("/").some((p) => p.startsWith(".")) ||
      name.split("/")[0]!.toLowerCase() === "cname"
    )
      result.preserve.push(name);
    else if (entry.mode === "100644" && prior.get(name) === entry.oid)
      result.remove.push(name);
    else result.conflict.push(name);
  }
  for (const file of snapshot.files) {
    const parts = file.path.split("/");
    const entry = tree.get(file.path);
    if (
      parts.some((p) => p.startsWith(".")) ||
      parts[0]!.toLowerCase() === "cname" ||
      parts.slice(0, -1).some((_, i) => {
        const parent = tree.get(parts.slice(0, i + 1).join("/"));
        return parent && parent.mode !== "040000";
      }) ||
      (entry && entry.mode !== "100644")
    ) {
      result.conflict.push(file.path);
      continue;
    }
    if (!entry) {
      result.add.push(file.path);
      continue;
    }
    const bytes = Buffer.from(file.base64, "base64");
    const oid = createHash(commit.length === 40 ? "sha1" : "sha256")
      .update("blob " + bytes.length + "\0")
      .update(bytes)
      .digest("hex");
    result[entry.oid === oid ? "unchanged" : "update"].push(file.path);
  }
  return result;
}
