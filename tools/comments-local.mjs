import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import http from "node:http";
import https from "node:https";
import worker from "../dist/apps/api/src/worker.js";
import admin from "../dist/apps/api/src/admin.js";

const [cert, key] = process.argv.slice(2);
const token = process.env.CORKORO_ADMIN_TOKEN;
if (
  !key ||
  !token ||
  process.env.CORKORO_ADMIN_ORIGIN !== "http://127.0.0.1:8788"
)
  throw new Error("请配置本地专用管理凭据，并指定证书和私钥路径");
const sqlite = new DatabaseSync(":memory:");
for (const file of [
  "0001_comments",
  "0002_reviews",
  "0003_visibility",
  "0004_article_access",
])
  sqlite.exec(
    readFileSync(
      new URL("../apps/api/migrations/" + file + ".sql", import.meta.url),
      "utf8",
    ),
  );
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
        (port === 8787 ? "https://" : "http://") + req.headers.host + req.url;
      const request = new Request(url, {
        method: req.method,
        headers: { ...req.headers, "cf-connecting-ip": "127.0.0.1" },
        ...(["POST", "PUT"].includes(req.method)
          ? { body: req, duplex: "half" }
          : {}),
      });
      const reply = await handler.fetch(request, env);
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
  https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }),
  8787,
  worker,
  {
    DB,
    COMMENT_ARTICLES: ["fixture-first", "fixture-related"],
    COMMENT_SITE_ORIGIN: "http://127.0.0.1:4321",
    COMMENT_LIMITER: { limit: () => ({ success: true }) },
  },
);
listen(http.createServer(), 8788, admin, {
  DB,
  COMMENT_ARTICLES: ["fixture-first", "fixture-related"],
  ADMIN_TOKEN_SHA256: createHash("sha256").update(token).digest("hex"),
});
