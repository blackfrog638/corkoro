import {
  desktopRelease,
  matchesDesktopRelease,
} from "../../../packages/content-contract/src/desktop.js";
import {
  previewResult,
  type PreviewResult,
} from "../../../packages/content-contract/src/results.js";
export type { PreviewResult } from "../../../packages/content-contract/src/results.js";
import { env } from "node:process";
import { githubResults } from "../../../packages/content-contract/src/github.js";
import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { isAbsolute } from "node:path";
import {
  envelopeSchema,
  type Command,
  type Envelope,
} from "../../../packages/content-contract/src/index.js";

export interface CliLocation {
  nodePath: string;
  cliPath: string;
}

const cliOptions = {
  env: { ...env, CORKORO_ADMIN_TOKEN: undefined },
  shell: false,
  windowsHide: true,
} as const;

function validateLocation({ nodePath, cliPath }: CliLocation) {
  if (!isAbsolute(nodePath) || !isAbsolute(cliPath)) {
    throw new Error(
      "请在 Corkoro 设置中填写 Node 可执行文件和 CLI 入口的绝对路径。",
    );
  }
}

export async function checkDesktopProtocol(location: CliLocation) {
  const { nodePath, cliPath } = location;
  validateLocation({ nodePath, cliPath });
  const upgrade =
    "请检查 CLI 路径，并确认完整桌面包已安装生产依赖。源码安装请运行 pnpm run build。";
  let data: unknown;
  try {
    const { stdout } = await promisify(execFile)(
      nodePath,
      [cliPath, "capabilities", "--json"],
      { ...cliOptions, encoding: "utf8", timeout: 10000, maxBuffer: 16384 },
    );
    data = JSON.parse(stdout);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new Error("找不到 Node，请检查可执行文件路径。");
  }
  if (matchesDesktopRelease(data)) {
    if (location.nodePath !== nodePath || location.cliPath !== cliPath)
      throw new Error("CLI 路径已变化，请重试。");
    return { nodePath, cliPath };
  }
  throw new Error(
    `请配套安装 Corkoro ${desktopRelease.version} 的插件与 CLI。` + upgrade,
  );
}

function readResult(
  output: string,
  command: Command,
  exitCode?: number,
): Envelope {
  let raw: unknown;
  try {
    raw = JSON.parse(output);
  } catch {
    throw new Error("CLI 没有返回有效 JSON。请检查 CLI 路径和配套版本。");
  }
  const result = envelopeSchema.safeParse(raw);
  if (
    !result.success ||
    result.data.command !== command ||
    (exitCode !== undefined && result.data.exitCode !== exitCode)
  ) {
    throw new Error("CLI 响应与插件协议不匹配。请检查配套版本。");
  }
  return result.data;
}

export async function runCli(
  location: CliLocation,
  command: Command,
  args: string[],
  beforeStart?: () => void,
) {
  location = await checkDesktopProtocol(location);
  beforeStart?.();
  return new Promise<Envelope>((resolve, reject) => {
    execFile(
      location.nodePath,
      [location.cliPath, ...command.split(" "), ...args, "--json"],
      { ...cliOptions, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
      (error, stdout) => {
        if (error && typeof error.code !== "number") {
          const detail =
            error.code === "ENOENT"
              ? "找不到 Node 可执行文件"
              : "CLI 进程异常结束";
          reject(
            new Error(`${detail}${error.code ? `（${error.code}）` : ""}。`),
          );
          return;
        }
        try {
          resolve(
            readResult(stdout, command, error ? (error.code as number) : 0),
          );
        } catch (error) {
          reject(error);
        }
      },
    );
  });
}

export function launchPreview(
  location: CliLocation,
  outputDirectory: string,
  port: number,
) {
  validateLocation(location);
  const child = spawn(
    location.nodePath,
    [
      location.cliPath,
      "preview",
      "--out-dir",
      outputDirectory,
      "--port",
      String(port),
      "--json",
    ],
    { ...cliOptions, stdio: ["ignore", "pipe", "ignore", "ipc"] },
  );
  const lines = createInterface({ input: child.stdout!, crlfDelay: Infinity });
  const closed = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.once("error", () => {
      if (child.pid === undefined) resolve();
    });
  });
  const stopped = new AbortController();
  const stop = async () => {
    stopped.abort();
    const timeout = setTimeout(() => child.kill("SIGKILL"), 5000);
    try {
      if (child.connected) child.disconnect();
      await closed;
    } finally {
      clearTimeout(timeout);
    }
  };
  const ready = new Promise<PreviewResult>((resolve, reject) => {
    stopped.signal.addEventListener(
      "abort",
      () => reject(new Error("已停止启动预览。")),
      { once: true },
    );
    child.on("error", () =>
      reject(new Error("无法启动预览进程，请检查 Node 和 CLI 路径。")),
    );
    lines.once("close", () => reject(new Error("预览进程在就绪前结束。")));
    lines.once("line", (line) => {
      try {
        const result = readResult(line, "preview");
        if (!result.ok) throw new Error(describeDiagnostics(result));
        const data = previewResult.parse(result.data);
        const url = new URL(data.url);
        if (
          url.protocol !== "http:" ||
          url.hostname !== "127.0.0.1" ||
          (port !== 0 && Number(url.port || 80) !== port) ||
          url.username ||
          url.password
        ) {
          throw new Error("CLI 返回了无效的本地预览地址。");
        }
        resolve(data);
      } catch (error) {
        reject(error);
      }
    });
  });
  return { ready, stop, closed };
}

export function describeDiagnostics(result: Envelope): string {
  return (
    result.diagnostics
      .map((diagnostic) => {
        const location = [
          diagnostic.location?.path,
          diagnostic.location?.line,
          diagnostic.location?.column,
        ]
          .filter((part) => part !== undefined && part !== null)
          .join(":");
        return [location, diagnostic.code, diagnostic.message]
          .filter(Boolean)
          .join(" ");
      })
      .join("\n") || `CLI 退出码 ${result.exitCode}`
  );
}

export async function runGithub<K extends keyof typeof githubResults>(
  location: CliLocation,
  action: K,
  args: string[],
  beforeStart?: () => void,
) {
  location = await checkDesktopProtocol(location);
  beforeStart?.();
  let stdout: string;
  try {
    ({ stdout } = await promisify(execFile)(
      location.nodePath,
      [location.cliPath, "github", action, ...args, "--json"],
      { ...cliOptions, encoding: "utf8", maxBuffer: 1024 * 1024 },
    ));
  } catch (error) {
    const reply = (error as { stdout?: string }).stdout;
    let detail = "CLI 未返回可识别的结果";
    if (reply) {
      try {
        detail = describeDiagnostics(envelopeSchema.parse(JSON.parse(reply)));
      } catch {
        /* Incomplete CLI response. */
      }
    }
    throw new Error(
      detail + (action === "push" ? "。请先测试连接并核对远端提交号。" : ""),
    );
  }
  return githubResults[action].parse(JSON.parse(stdout)) as ReturnType<
    (typeof githubResults)[K]["parse"]
  >;
}
export async function moderate(
  location: CliLocation,
  origin: string,
  action:
    | "list"
    | "approve"
    | "reject"
    | "hide"
    | "unhide"
    | "articles"
    | "article-status"
    | "open-article"
    | "close-article",
  id?: number | string,
  queue = "pending",
  token = process.env.CORKORO_ADMIN_ORIGIN === origin
    ? process.env.CORKORO_ADMIN_TOKEN
    : undefined,
  beforeStart?: () => void,
) {
  location = await checkDesktopProtocol(location);
  beforeStart?.();
  const args = id
    ? action === "list"
      ? ["--after", String(id)]
      : [String(id)]
    : [];
  const { stdout } = await promisify(execFile)(
    location.nodePath,
    [
      location.cliPath,
      "comments",
      action,
      ...(action === "list" && queue !== "pending" ? ["--status", queue] : []),
      ...args,
      "--origin",
      origin,
      "--json",
    ],
    {
      ...cliOptions,
      env: {
        ...process.env,
        CORKORO_ADMIN_ORIGIN: origin,
        CORKORO_ADMIN_TOKEN: token,
      },
      maxBuffer: 4 * 1024 * 1024,
      timeout: 30000,
    },
  );
  const reply = JSON.parse(stdout);
  if (
    reply.ok !== true ||
    reply.command !== "comments " + action ||
    reply.exitCode !== 0
  )
    throw new Error();
  return reply.data as unknown;
}
