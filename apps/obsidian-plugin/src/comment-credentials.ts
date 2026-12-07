import { createHash } from "node:crypto";
import type CorkoroPlugin from "./main.js";

export const secretId = (origin: string) =>
  "corkoro-comments-" +
  createHash("sha256").update(origin).digest("hex").slice(0, 40);

export function commentConnection(plugin: CorkoroPlugin, env = process.env) {
  const { commentProfile, previewAdminOrigin, productionAdminOrigin } =
    plugin.settings;
  if (commentProfile === "environment")
    return { origin: env.CORKORO_ADMIN_ORIGIN, token: env.CORKORO_ADMIN_TOKEN };
  const origin =
    commentProfile === "preview"
      ? previewAdminOrigin
      : commentProfile === "production"
        ? productionAdminOrigin
        : undefined;
  return {
    origin,
    token: origin
      ? (plugin.app.secretStorage.getSecret(secretId(origin)) ?? undefined)
      : undefined,
  };
}
