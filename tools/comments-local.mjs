import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import http from "node:http";
import https from "node:https";
import worker from "../dist/apps/api/src/worker.js";
import admin from "../dist/apps/api/src/admin.js";

const [cert, key] = process.argv.slice(2);
const persistent = cert === "--database";
const token = process.env.CORKORO_ADMIN_TOKEN;
const digest = persistent
  ? process.env.CORKORO_LOCAL_TOKEN_SHA256
  : token && createHash("sha256").update(token).digest("hex");
if (
  !key ||
  !/^[a-f0-9]{64}$/.test(digest ?? "") ||
  (persistent
    ? !isAbsolute(key)
    : process.env.CORKORO_ADMIN_ORIGIN !== "http://127.0.0.1:8788")
)
  throw new Error(
    "请提供专用数据库绝对路径和令牌摘要，或指定证书、私钥和本机管理凭据",
  );

const sqlite = new DatabaseSync(persistent ? key : ":memory:");
const migrations = [
  "0001_comments",
  "0002_reviews",
  "0003_visibility",
  "0004_article_access",
];
sqlite.exec("BEGIN IMMEDIATE");
try {
  const { user_version: version } = sqlite.prepare("PRAGMA user_version").get();
  const { application_id: appId } = sqlite
    .prepare("PRAGMA application_id")
    .get();
  const applicationId = 0x434f524b;
  if (
    appId !== applicationId &&
    (appId !== 0 ||
      version !== 0 ||
      sqlite.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get())
  )
    throw new Error("请使用 Corkoro 本地测试专用数据库");
  if (version < 0 || version > migrations.length)
    throw new Error("未知的数据库版本");
  for (const file of migrations.slice(version)) {
    sqlite.exec(
      readFileSync(
        new URL("../apps/api/migrations/" + file + ".sql", import.meta.url),
        "utf8",
      ),
    );
  }
  sqlite.exec(
    `PRAGMA application_id = ${applicationId}; PRAGMA user_version = ${migrations.length}; COMMIT`,
  );
} catch (error) {
  sqlite.exec("ROLLBACK");
  throw error;
}
const articles = persistent ? [] : ["fixture-first", "fixture-related"];
const DB = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    return {
      bind(...args) {
        return {
          run: () => stmt.run(...args),
          all: () => ({ results: stmt.all(...args) }),
        };
      },
    };
  },
};
function listen(server, port, handler, env) {
  server.on("request", async (req, res) => {
    try {
      if (
        req.headers.host !== "127.0.0.1:" + port ||
        !req.url.startsWith("/")
      ) {
        res.writeHead(400).end();
        return;
      }
      const url =
        (port === 8787 && !persistent ? "https://" : "http://") +
        req.headers.host +
        req.url;
      const request = new Request(url, {
        method: req.method,
        headers: { ...req.headers, "cf-connecting-ip": "127.0.0.1" },
        ...(["POST", "PUT"].includes(req.method)
          ? { body: req, duplex: "half" }
          : {}),
      });
      const origin = request.headers.get("Origin");
      const localPreview =
        persistent &&
        port === 8787 &&
        /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin ?? "");
      const reply = await handler.fetch(
        request,
        localPreview ? { ...env, COMMENT_SITE_ORIGIN: origin } : env,
      );
      res
        .writeHead(reply.status, Object.fromEntries(reply.headers))
        .end(await reply.text());
    } catch {
      res.writeHead(500).end();
    }
  });
  server.listen(port, "127.0.0.1", () => console.log("评论测试端口", port));
}
listen(
  persistent
    ? http.createServer()
    : https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }),
  8787,
  worker,
  {
    DB,
    COMMENT_ARTICLES: articles,
    COMMENT_SITE_ORIGIN: "http://127.0.0.1:4321",
    COMMENT_LIMITER: { limit: () => ({ success: true }) },
  },
);
listen(http.createServer(), 8788, admin, {
  DB,
  COMMENT_ARTICLES: articles,
  ADMIN_TOKEN_SHA256: digest,
});
