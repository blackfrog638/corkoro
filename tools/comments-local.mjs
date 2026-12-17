import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import http from "node:http";
import https from "node:https";
import worker from "../dist/apps/api/src/worker.js";
import admin from "../dist/apps/api/src/admin.js";

import { migrateLocalDatabase } from "../dist/apps/api/src/local-database.js";

const [cert, key, ports] = process.argv.slice(2);
const persistent = cert === "--database";
const localOrigin = /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/;
const loginOrigin = persistent && process.env.CORKORO_LOCAL_SITE_ORIGIN;
if (
  loginOrigin &&
  (!localOrigin.test(loginOrigin) ||
    new URL(loginOrigin).origin !== loginOrigin)
)
  throw new Error("GitHub 登录须指定固定的本机预览来源");
const token = process.env.CORKORO_ADMIN_TOKEN;
const digest = persistent
  ? process.env.CORKORO_LOCAL_TOKEN_SHA256
  : token && createHash("sha256").update(token).digest("hex");
if (
  !key ||
  process.argv.length > 5 ||
  (ports !== undefined && (!persistent || ports !== "--ephemeral-ports")) ||
  !/^[a-f0-9]{64}$/.test(digest ?? "") ||
  (persistent
    ? !isAbsolute(key)
    : process.env.CORKORO_ADMIN_ORIGIN !== "http://127.0.0.1:8788")
)
  throw new Error(
    "请提供专用数据库绝对路径和令牌摘要，或指定证书、私钥和本机管理凭据",
  );

const sqlite = new DatabaseSync(persistent ? key : ":memory:");
sqlite.exec("BEGIN IMMEDIATE");
try {
  migrateLocalDatabase(sqlite);
  sqlite.exec("COMMIT");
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
function listen(server, defaultPort, handler, env) {
  const isPublic = handler === worker;
  server.on("request", async (req, res) => {
    try {
      if (
        req.headers.host !== "127.0.0.1:" + server.address().port ||
        !req.url.startsWith("/")
      ) {
        res.writeHead(400).end();
        return;
      }
      const url =
        (isPublic && !persistent ? "https://" : "http://") +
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
        isPublic &&
        !loginOrigin &&
        localOrigin.test(origin ?? "");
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
  server.listen(ports ? 0 : defaultPort, "127.0.0.1", () => {
    const port = server.address().port;
    if (ports)
      console.log(
        JSON.stringify({ service: isPublic ? "public" : "admin", port }),
      );
    else console.log("评论测试端口", port);
  });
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
    COMMENT_SITE_ORIGIN: loginOrigin || "http://127.0.0.1:4321",
    ...(loginOrigin && {
      GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
      GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
    }),
    COMMENT_LIMITER: { limit: () => ({ success: true }) },
  },
);
listen(http.createServer(), 8788, admin, {
  DB,
  COMMENT_ARTICLES: articles,
  ADMIN_TOKEN_SHA256: digest,
});
