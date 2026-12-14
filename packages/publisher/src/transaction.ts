import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { canonical, forbidden, hash } from "./files.js";
import { cancelled, Failure } from "./errors.js";
import { parseJson } from "../../content-contract/src/index.js";

function ignoreMissing(error: NodeJS.ErrnoException) {
  if (error.code !== "ENOENT") throw error;
}

async function safeFile(p: string, allowMissing = false) {
  try {
    const s = await fs.lstat(p);
    if (s.isSymbolicLink() || !s.isFile() || s.nlink !== 1)
      throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
  } catch (e) {
    if (allowMissing && (e as NodeJS.ErrnoException).code === "ENOENT") return;
    throw e;
  }
}
export async function openTransaction(input: string, signal?: AbortSignal) {
  cancelled(signal);
  if (
    !["win32", "linux", "darwin"].includes(process.platform) ||
    !path.isAbsolute(input) ||
    input.startsWith("\\\\")
  )
    throw new Failure("TRANSACTION_UNSUPPORTED", 4);
  if (forbidden(input)) throw new Failure("PATH_OUT_OF_SCOPE", 3);
  await safeFile(input, true);
  const target = await canonical(input),
    parent = path.dirname(target);
  if (target.startsWith("\\\\"))
    throw new Failure("TRANSACTION_UNSUPPORTED", 4);
  const windows = process.platform === "win32";
  const helper = fileURLToPath(
    new URL(
      windows
        ? "../native/windows-transaction.ps1"
        : "../native/posix-transaction.py",
      import.meta.url,
    ),
  );
  const executable = windows
    ? path.join(
        process.env.SystemRoot ?? "C:\\Windows",
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      )
    : "/usr/bin/python3";
  const child = spawn(
    executable,
    windows
      ? ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", helper]
      : ["-I", helper],
    { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false },
  );
  let spawnError: Error | undefined;
  const exited = new Promise<void>((resolve) => {
    child.once("close", () => resolve());
  });
  child.on("error", (e) => {
    spawnError = e;
  });
  child.stdin.on("error", () => {});
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout });
  const iterator = lines[Symbol.asyncIterator]();
  let committing = false,
    closed = false;
  const stop = () => {
    if (!committing) child.stdin.end();
  };
  signal?.addEventListener("abort", stop, { once: true });
  const close = async () => {
    if (!closed) {
      closed = true;
      signal?.removeEventListener("abort", stop);
      child.stdin.end();
    }
    await exited;
  };
  const send = (v: unknown) => child.stdin.write(JSON.stringify(v) + "\n");
  const receive = async (
    phase: "support" | "install-state" | "lock" | "commit",
  ) => {
    const line = await iterator.next();
    if (line.done || spawnError)
      throw new Failure(
        committing ? "COMMIT_UNKNOWN" : "TRANSACTION_UNSUPPORTED",
        committing ? 5 : 4,
      );
    let r: {
      status?: string;
      code?: string;
      error?: unknown;
      operation?: unknown;
    };
    try {
      r = JSON.parse(line.value);
      if (
        !r ||
        typeof r !== "object" ||
        (!["supported", "ready", "committed"].includes(r.status ?? "") &&
          ![
            "TRANSACTION_UNSUPPORTED",
            "CONFIG_BUSY",
            "IO_ERROR",
            "UNSAFE_TRANSACTION_STATE",
            "CONFIG_EXISTS",
            "CONFIG_CHANGED",
            "COMMIT_UNKNOWN",
          ].includes(r.code ?? ""))
      )
        throw new Error("Invalid response");
    } catch {
      throw new Failure(
        committing ? "COMMIT_UNKNOWN" : "TRANSACTION_UNSUPPORTED",
        committing ? 5 : 4,
      );
    }
    if (
      r.code === "IO_ERROR" &&
      typeof r.error === "string" &&
      /^E[A-Z0-9]{1,31}$/.test(r.error)
    ) {
      const detail =
        typeof r.operation === "string" && /^[a-z-]{1,20}$/.test(r.operation)
          ? " " + r.operation
          : "";
      throw new Failure(
        r.code,
        4,
        `Transaction ${phase}${detail} failed (${r.error})`,
      );
    }
    if (r.code) throw new Failure(r.code, r.code === "COMMIT_UNKNOWN" ? 5 : 4);
    return r;
  };
  let stateDir: string;
  try {
    send({ path: target });
    await receive("support");
    cancelled(signal);
    await fs.mkdir(parent, { recursive: true });
    stateDir = path.join(parent, ".corkoro-state");
    try {
      await fs.lstat(stateDir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      // Publish the directory and its marker together, without replacing even
      // an empty pre-existing directory. The staging area contains no Vault data.
      const stage = await fs.mkdtemp(path.join(parent, ".corkoro-init-"));
      const owned = await fs.lstat(stage, { bigint: true });
      const marker = path.join(stage, "marker.json");
      let ownedMarker: { dev: bigint; ino: bigint } | undefined;
      try {
        const file = await fs.open(marker, "wx");
        try {
          ownedMarker = await file.stat({ bigint: true });
          await file.writeFile(
            JSON.stringify({ format: "corkoro-transactions", version: 1 }),
          );
        } finally {
          await file.close();
        }
        send({ action: "install-state", stage });
        await receive("install-state");
      } finally {
        const current = await fs
          .lstat(stage, { bigint: true })
          .catch(ignoreMissing);
        if (current && current.dev === owned.dev && current.ino === owned.ino) {
          const entry = await fs
            .lstat(marker, { bigint: true })
            .catch(ignoreMissing);
          if (
            ownedMarker &&
            entry?.dev === ownedMarker.dev &&
            entry.ino === ownedMarker.ino
          )
            await fs.unlink(marker);
          await fs.rmdir(stage);
        }
      }
    }
    const d = await fs.lstat(stateDir);
    if (!d.isDirectory() || d.isSymbolicLink())
      throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
    const marker = path.join(stateDir, "marker.json");
    await safeFile(marker).catch((e) => {
      if ((e as NodeJS.ErrnoException).code === "ENOENT")
        throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
      throw e;
    });
    let metadata: unknown;
    try {
      metadata = parseJson(await fs.readFile(marker));
    } catch {
      throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
    }
    if (
      JSON.stringify(metadata) !==
      JSON.stringify({ format: "corkoro-transactions", version: 1 })
    )
      throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
    cancelled(signal);
    if (windows) {
      const key = createHash("sha256")
        .update(target.toUpperCase())
        .digest("hex");
      const lock = path.join(stateDir, key + ".lock");
      await safeFile(lock, true);
      send({ lock });
    } else {
      send({ action: "lock" });
    }
    await receive("lock");
    cancelled(signal);
    await safeFile(target, true);
  } catch (e) {
    await close();
    cancelled(signal);
    throw e;
  }
  let initialIdentity: string | null = null;
  try {
    const st = await fs.stat(target, { bigint: true });
    initialIdentity = `${st.dev}:${st.ino}`;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
      await close();
      throw e;
    }
  }
  async function verifyTargetIdentity() {
    let currentIdentity: string | null = null;
    try {
      const st = await fs.stat(target, { bigint: true });
      currentIdentity = `${st.dev}:${st.ino}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    if (currentIdentity !== initialIdentity)
      throw new Failure(
        initialIdentity === null ? "CONFIG_EXISTS" : "CONFIG_CHANGED",
        4,
      );
  }
  let leftovers: boolean;
  const directories = new Map<string, { dev: bigint; ino: bigint }>();
  try {
    for (const directory of [parent, stateDir]) {
      const st = await fs.lstat(directory, { bigint: true });
      if (!st.isDirectory() || st.isSymbolicLink())
        throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
      directories.set(directory, { dev: st.dev, ino: st.ino });
    }
    leftovers = (await fs.readdir(stateDir)).some((s) => s.endsWith(".tmp"));
  } catch (e) {
    await close();
    throw e;
  }
  async function verifyDirectories() {
    for (const [directory, expected] of directories) {
      const st = await fs.lstat(directory, { bigint: true });
      if (
        !st.isDirectory() ||
        st.isSymbolicLink() ||
        st.dev !== expected.dev ||
        st.ino !== expected.ino
      )
        throw new Failure("UNSAFE_TRANSACTION_STATE", 4);
    }
  }
  let cleanupPending = false;
  return {
    target,
    close,
    leftovers,
    get cleanupPending() {
      return cleanupPending;
    },
    async commit(bytes: Buffer, expected: string | null) {
      let temp: string | undefined,
        identity: { dev: bigint; ino: bigint } | undefined,
        unknown = false;
      try {
        cancelled(signal);
        await verifyDirectories();
        await safeFile(target, true);
        await verifyTargetIdentity();
        temp = path.join(stateDir, randomUUID() + ".tmp");
        const f = await fs.open(temp, "wx", 0o600);
        try {
          await f.writeFile(bytes);
          await f.sync();
          identity = await f.stat({ bigint: true });
        } finally {
          await f.close();
        }
        cancelled(signal);
        await verifyDirectories();
        await safeFile(target, true);
        await verifyTargetIdentity();
        committing = true;
        send({ action: "commit", temp, expected });
        const response = await receive("commit");
        if (response.status !== "committed")
          throw new Failure("COMMIT_UNKNOWN", 5);
        return {
          version: hash(bytes),
          cancelledAfterCommit: signal?.aborted ?? false,
        };
      } catch (e) {
        unknown =
          committing &&
          (!(e instanceof Failure) || e.code === "COMMIT_UNKNOWN");
        if (unknown) throw new Failure("COMMIT_UNKNOWN", 5);
        if (committing && signal?.aborted) throw new Failure("CANCELLED", 130);
        throw e;
      } finally {
        if (temp && identity && !unknown) {
          try {
            await verifyDirectories();
            const st = await fs.lstat(temp, { bigint: true });
            if (
              st.dev === identity.dev &&
              st.ino === identity.ino &&
              !st.isSymbolicLink()
            )
              await fs.unlink(temp);
            else cleanupPending = true;
          } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== "ENOENT")
              cleanupPending = true;
          }
        }
        if (unknown) cleanupPending = true;
        await close();
      }
    },
  };
}
