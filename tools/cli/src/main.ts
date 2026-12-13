import { runModeration } from "./moderation.js";
import { status } from "./status.js";
import { deploy } from "./deploy.js";
import { compareOnline } from "./article-review.js";
import { compareSite } from "./compare-site.js";
import { startPreview } from "../../../apps/web/src/preview.js";
import { failure, cancelled } from "../../../packages/publisher/src/errors.js";
import { executeBuild } from "./build.js";
import {
  execute,
  Failure,
  type Request,
} from "../../../packages/publisher/src/index.js";
import {
  commandSchema,
  type Envelope,
} from "../../../packages/content-contract/src/index.js";
const args = process.argv.slice(2),
  json = args.includes("--json");
let command: Envelope["command"] = null;
const abort = new AbortController();
process.on("SIGINT", () => abort.abort());
process.on("SIGTERM", () => abort.abort());
function parse(): Request | "help" | "version" {
  if (args.length === 1 && args[0] === "--version") return "version";
  if (
    args.at(-1) === "--help" &&
    (args.length === 1 ||
      (args.length === 2 &&
        [
          "inspect",
          "init",
          "content",
          "comments",
          "check",
          "plan",
          "build",
          "preview",
          "status",
          "deploy",
          "compare-online",
          "compare-site",
        ].includes(args[0]!)) ||
      (args.length === 3 &&
        ((args[0] === "content" &&
          [
            "list",
            "add",
            "remove",
            "sync",
            "site",
            "taxonomy",
            "comments",
          ].includes(args[1]!)) ||
          (args[0] === "comments" &&
            [
              "list",
              "approve",
              "reject",
              "hide",
              "unhide",
              "articles",
              "article-status",
              "open-article",
              "close-article",
              "export",
              "restore",
            ].includes(args[1]!)))))
  )
    return "help";
  let offset = 1;
  const name =
    args[0] === "content"
      ? ((offset = 2), `content ${args[1] ?? ""}`)
      : args[0];
  const known = commandSchema.safeParse(name);
  if (!known.success)
    throw new Failure(
      ["build", "preview", "deploy", "status", "comments"].includes(
        args[0] ?? "",
      )
        ? "UNSUPPORTED_COMMAND"
        : "INVALID_ARGUMENT",
      2,
    );
  command = known.data;
  const allowed: Record<string, string[]> = {
    "compare-online": ["out-dir", "json"],
    "compare-site": ["out-dir", "repo", "branch", "json"],
    status: ["repo", "branch", "expected", "json"],
    deploy: [
      "out-dir",
      "snapshot",
      "repo",
      "branch",
      "expected",
      "deployment-id",
      "json",
    ],
    inspect: ["source", "format", "json"],
    init: ["source", "config", "out-dir", "format", "json"],
    "content sync": ["config", "version", "source", "json"],
    "content comments": ["config", "version", "json"],
    "content site": ["config", "version", "json"],
    "content taxonomy": ["config", "version", "json"],
    "content list": ["config", "json"],
    "content add": ["config", "slug", "id", "json"],
    "content remove": ["config", "json"],
    check: ["config", "json"],
    plan: ["config", "json"],
    build: ["config", "json"],
    preview: ["out-dir", "port", "json"],
  };
  const values: Record<string, string> = {};
  const positions: string[] = [];
  for (let i = offset; i < args.length; i++) {
    const token = args[i]!;
    if (token.startsWith("--")) {
      const key = token.slice(2);
      if (!allowed[command]!.includes(key) || Object.hasOwn(values, key))
        throw new Failure("INVALID_ARGUMENT", 2, "Unknown or repeated option");
      if (key === "json") {
        values[key] = "true";
        continue;
      }
      const v = args[++i];
      if (!v || v.startsWith("--"))
        throw new Failure("INVALID_ARGUMENT", 2, "Missing option value");
      values[key] = v;
    } else positions.push(token);
  }
  const required =
    command === "compare-online"
      ? ["out-dir"]
      : command === "compare-site"
        ? ["out-dir", "repo", "branch"]
        : command === "status"
          ? ["repo", "branch", "expected"]
          : command === "deploy"
            ? ["repo", "branch", "expected", "deployment-id"]
            : command === "preview"
              ? ["out-dir"]
              : command === "inspect"
                ? ["source", "format"]
                : command === "init"
                  ? ["source", "format", "config", "out-dir"]
                  : command === "content add"
                    ? ["config", "slug"]
                    : ["config"];
  if (
    required.some((k) => !values[k]) ||
    positions.length !==
      ([
        "compare-online",
        "content add",
        "content remove",
        "content sync",
        "content site",
        "content taxonomy",
        "content comments",
      ].includes(command)
        ? 1
        : 0) ||
    positions.some((s) => !s)
  )
    throw new Failure("INVALID_ARGUMENT", 2, "Missing or extra arguments");
  if (
    values.format &&
    !["markdown", "obsidian-markdown"].includes(values.format)
  )
    throw new Failure("INVALID_ARGUMENT", 2, "Unsupported source format");
  if (
    values.port !== undefined &&
    (!/^\d+$/.test(values.port) || Number(values.port) > 65535)
  )
    throw new Failure("INVALID_ARGUMENT", 2, "Invalid preview port");
  return {
    command,
    version: values.version,
    snapshot: values.snapshot,
    repository: values.repo,
    branch: values.branch,
    expected: values.expected,
    deploymentId: values["deployment-id"],
    port: values.port === undefined ? undefined : Number(values.port),
    config: values.config,
    source: values.source,
    format: values.format as Request["format"],
    outDir: values["out-dir"],
    slug: values.slug,
    id: values.id,
    target: positions[0],
  };
}
try {
  if (args.length === 2 && args[0] === "capabilities" && args[1] === "--json") {
    process.stdout.write(
      JSON.stringify({ application: "corkoro", desktopProtocol: 3 }) + "\n",
    );
  } else if (args[0] === "github" && args.at(-1) === "--json") {
    const data = await (await import("./github.js")).github(args.slice(1, -1));
    process.stdout.write(JSON.stringify(data) + "\n");
  } else if (
    args[0] === "comments" &&
    [
      "list",
      "approve",
      "reject",
      "hide",
      "unhide",
      "articles",
      "article-status",
      "open-article",
      "close-article",
      "export",
      "restore",
    ].includes(args[1] ?? "") &&
    !(args.length === 3 && args[2] === "--help")
  ) {
    const result = ["export", "restore"].includes(args[1]!)
      ? await (await import("./comment-backup.js")).runBackup(args.slice(1))
      : await runModeration(args.slice(1), abort.signal);
    process.exitCode = result.exitCode;
    process.stdout.write(
      JSON.stringify(result, null, json ? undefined : 2) + "\n",
    );
  } else {
    const request = parse();
    if (request === "help")
      process.stdout.write(
        "Corkoro local CLI\ncapabilities --json\ngithub remotes|clone|test|push <arguments> --json (see docs/cli.md)\ninspect --source <dir> --format <format> [--json]\ninit --source <dir> --config <file> --out-dir <dir> --format <format> [--json]\ncontent sync <property> --source <absolute-root> --version <configVersion> --config <file> [--json]\ncontent comments <https-origin|null> --version <configVersion> --config <file> [--json]\ncontent site <site-json> --config <file> --version <configVersion> [--json]\ncontent taxonomy <mapping-json|null> --version <configVersion> --config <file> [--json]\ncontent list --config <file> [--json]\ncontent add <source.md> --slug <slug> [--id <id>] --config <file> [--json]\ncontent remove <id> --config <file> [--json]\ncheck --config <file> [--json]\nplan --config <file> [--json]\nbuild --config <file> [--json]\npreview --out-dir <dir> [--port <port>] [--json]\ncompare-online <https-site-base> --out-dir <dir> [--json]\ncompare-site --out-dir <dir> --repo <local-repo> --branch <branch> [--json]\ndeploy (--snapshot <file> | --out-dir <dir>) --repo <local-repo> --branch <branch> --expected <commit> --deployment-id <id> [--json]\nstatus --repo <owner/name> --branch <branch> --expected <commit> [--json]\ncomments export|restore --db <local-sqlite> --file <backup.json> [--json]\ncomments list [--status pending|visible|hidden] --origin <url> [--after <id>] [--json]\ncomments articles <request-json> --origin <管理地址> [--json]\ncomments article-status|open-article|close-article <articleId> --origin <url> [--json]\ncomments approve|reject|hide|unhide <id> --origin <url> [--json]\n",
      );
    else if (request === "version") process.stdout.write("0.0.0\n");
    else if (request.command === "preview") {
      const disconnect = () => abort.abort();
      const releaseChannel = () => {
        process.off("disconnect", disconnect);
        if (process.connected) process.disconnect?.();
      };
      if (typeof process.disconnect === "function") {
        process.once("disconnect", disconnect);
        if (!process.connected) disconnect();
      }
      try {
        cancelled(abort.signal);
        const preview = await startPreview(request.outDir!, request.port);
        if (abort.signal.aborted) {
          await preview.close();
          cancelled(abort.signal);
        }
        abort.signal.addEventListener(
          "abort",
          () => {
            void preview.close().finally(releaseChannel);
          },
          { once: true },
        );
        const result = {
          schemaVersion: 1,
          command: "preview",
          ok: true,
          exitCode: 0,
          effect: "none",
          configVersion: null,
          data: { url: preview.url, buildId: preview.buildId },
          diagnostics: [],
        };
        process.stdout.write(
          json
            ? JSON.stringify(result) + "\n"
            : `Preview: ${preview.url} (Ctrl+C to stop)\n`,
        );
      } catch (error) {
        releaseChannel();
        throw error;
      }
    } else {
      const result =
        request.command === "compare-online"
          ? await compareOnline(request, abort.signal)
          : request.command === "compare-site"
            ? await compareSite(request, abort.signal)
            : request.command === "status"
              ? await status(request, abort.signal)
              : request.command === "deploy"
                ? await deploy(request, abort.signal)
                : request.command === "build"
                  ? await executeBuild(request.config!, abort.signal)
                  : await execute(request, abort.signal);
      process.exitCode = result.exitCode;
      process.stdout.write(
        json
          ? JSON.stringify(result) + "\n"
          : `${result.command}: ${result.ok ? "OK" : "FAILED"} (effect=${result.effect})\n${result.data ? JSON.stringify(result.data, null, 2) + "\n" : ""}${result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n")}\n`,
      );
    }
  }
} catch (e) {
  const err = failure(e);
  process.exitCode = err.exitCode;
  const result: Envelope = {
    schemaVersion: 1,
    command,
    ok: false,
    exitCode: err.exitCode,
    effect: err.exitCode === 5 ? "unknown" : "none",
    configVersion: null,
    data: null,
    diagnostics: [
      {
        code: err.code,
        severity: "error",
        message: err.message,
        location: null,
      },
    ],
  };
  process.stdout.write(
    json ? JSON.stringify(result) + "\n" : `${err.code}: ${err.message}\n`,
  );
}
