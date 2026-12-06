import { captureDeployment } from "../../../apps/web/src/deployment.js";
import { parseBundle } from "../../../packages/publisher/src/bundle.js";
import { cancelled, Failure } from "../../../packages/publisher/src/errors.js";
import type { Request } from "../../../packages/publisher/src/index.js";
import {
  digestJson,
  type ContentBundle,
} from "../../../packages/content-contract/src/bundle.js";
import type { DeploymentSnapshot } from "../../../packages/content-contract/src/deployment.js";
import {
  articleComparison,
  envelopeSchema,
  requestSchema,
} from "../../../packages/content-contract/src/index.js";

export function currentBundle(snapshot: DeploymentSnapshot) {
  const file = snapshot.files.find((f) => f.path === "content.bundle.json")!;
  return parseBundle(Buffer.from(file.base64, "base64"));
}

function address(bundle: ContentBundle) {
  const site = bundle.manifest.site.address;
  return site ? site.origin + site.base : "/";
}
function versions(bundle: ContentBundle) {
  return bundle.manifest.documents.map((doc) => ({
    ...doc,
    version: { title: doc.title, url: address(bundle) + doc.route.slice(1) },
  }));
}

export function compareArticles(
  previous: ContentBundle,
  current: ContentBundle,
) {
  const next = versions(current);
  const occupied = new Set(next.map((d) => d.version.url));
  const articles = (docs: ReturnType<typeof versions>) =>
    new Map(docs.filter((d) => d.kind === "article").map((d) => [d.id, d]));
  const before = articles(versions(previous)),
    after = articles(next);
  const changes = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id),
      b = after.get(id);
    if (a && b && digestJson(a) === digestJson(b)) continue;
    changes.push({
      id,
      before: a?.version ?? null,
      after: b?.version ?? null,
      reused:
        !!a && a.version.url !== b?.version.url && occupied.has(a.version.url),
    });
  }
  return articleComparison.parse({
    buildId: current.buildId,
    baselineId: previous.buildId,
    changes,
  });
}

export async function readOnline(base: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(20000);
  const response = await fetch(base + "content.bundle.json", {
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (response.status !== 200 || !response.body)
    throw new Error("未取得完整的公开内容包。");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 32 * 1024 * 1024) throw new Error("公开内容包超过 32 MiB。");
    chunks.push(chunk);
  }
  const baseline = parseBundle(Buffer.concat(chunks));
  if (address(baseline) !== base)
    throw new Error("公开内容包的站点地址不匹配。");
  return baseline;
}

export async function compareOnline(req: Request, signal?: AbortSignal) {
  if (!requestSchema.safeParse(req).success)
    throw new Failure("INVALID_ARGUMENT", 2);
  const current = currentBundle(await captureDeployment(req.outDir!, signal));
  const base = address(current);
  if (!base.startsWith("https://") || base !== req.target)
    throw new Failure(
      "INVALID_ARGUMENT",
      2,
      "地址必须与本次构建的 HTTPS 站点地址一致。",
    );
  let baseline;
  try {
    baseline = await readOnline(base, signal);
  } catch (error) {
    cancelled(signal);
    throw new Failure(
      "ONLINE_BASELINE_UNAVAILABLE",
      4,
      "无法确认线上版本。请核对站点地址、网络及公开内容包。" +
        (error as Error).message,
    );
  }
  cancelled(signal);
  return envelopeSchema.parse({
    schemaVersion: 1,
    command: "compare-online",
    ok: true,
    exitCode: 0,
    effect: "none",
    configVersion: null,
    data: compareArticles(baseline, current),
    diagnostics: [],
  });
}
