import path from "node:path";
import { mkdir } from "node:fs/promises";
import {
  githubUrl,
  gitCommit,
} from "../../../packages/content-contract/src/github.js";
import { repositoryGit } from "./git-site.js";
import { literalRemote, uploadSite } from "./upload.js";
import { Failure } from "../../../packages/publisher/src/errors.js";

export async function github(args: string[]) {
  const [action, repo, remote, branch, output, expected, commit, id] = args;
  const arity = { remotes: 2, clone: 4, test: 4, push: 8 } as const;
  if (
    !Object.hasOwn(arity, action ?? "") ||
    args.length !== arity[action as keyof typeof arity] ||
    !repo ||
    !path.isAbsolute(repo) ||
    args.some((v) => !v || v.startsWith("-"))
  )
    throw new Failure("INVALID_ARGUMENT", 2);
  const git = repositoryGit(repo);
  if (action === "remotes") {
    if (git(["rev-parse", "--show-prefix"]).toString().trim())
      throw new Failure("INVALID_DEPLOY_TARGET", 2);
    const remotes = [];
    for (const name of git(["remote"])
      .toString()
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)) {
      for (const raw of git([
        "remote",
        "get-url",
        "--push",
        "--all",
        "--",
        name,
      ])
        .toString()
        .trim()
        .split(/\r?\n/)) {
        const url = githubUrl.safeParse(
          raw.endsWith(".git") ? raw : raw + ".git",
        );
        if (url.success) remotes.push({ name, url: url.data });
      }
    }
    return { remotes };
  }
  if (!githubUrl.safeParse(remote).success || !branch)
    throw new Failure("INVALID_REMOTE", 2);
  if (action === "push")
    return uploadSite(
      { output: output! },
      repo,
      branch,
      remote!,
      expected!,
      commit!,
      id!,
    );
  return connectBranch(
    action === "clone" ? "clone" : "test",
    repo,
    remote!,
    branch,
  );
}

export async function connectBranch(
  action: "clone" | "test",
  repo: string,
  remote: string,
  branch: string,
) {
  const git = repositoryGit(repo);
  const ref = "refs/heads/" + branch;
  let localCommit: string | undefined;
  if (action === "clone") {
    const parent = repositoryGit(path.dirname(repo));
    parent(["check-ref-format", "--branch", branch]);
    await mkdir(repo);
    git(["init", "--bare", "--template=", "--initial-branch=" + branch]);
  } else {
    if (git(["rev-parse", "--show-prefix"]).toString().trim())
      throw new Failure("INVALID_DEPLOY_TARGET", 2);
    localCommit = git(["show-ref", "--verify", "--hash", "--", ref])
      .toString()
      .trim();
  }
  git(["check-ref-format", ref]);
  const { opts, alias } = literalRemote(git, remote, path.isAbsolute(remote));
  if (action === "clone") {
    git([
      ...opts,
      "fetch",
      "--no-tags",
      "--no-recurse-submodules",
      alias,
      ref + ":" + ref,
    ]);
    git(["remote", "add", "origin", remote!]);
    return { commit: git(["rev-parse", "--verify", ref]).toString().trim() };
  }
  const tip = git([...opts, "ls-remote", "--refs", alias, ref])
    .toString()
    .trim()
    .split("\t");
  if (tip[1] !== ref || !gitCommit.safeParse(tip[0]).success)
    throw new Failure("REMOTE_BRANCH_MISSING", 4);
  return { commit: tip[0], localCommit };
}
