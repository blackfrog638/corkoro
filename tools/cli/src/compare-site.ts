import { compareArticles, currentBundle } from "./article-review.js";
import { parseBundle } from "../../../packages/publisher/src/bundle.js";
import { captureDeployment } from "../../../apps/web/src/deployment.js";
import {
  envelopeSchema,
  requestSchema,
} from "../../../packages/content-contract/src/index.js";
import {
  cancelled,
  diag,
  Failure,
} from "../../../packages/publisher/src/errors.js";
import type { Request } from "../../../packages/publisher/src/index.js";
import { compare, repositoryGit } from "./git-site.js";

export async function compareSite(req: Request, signal?: AbortSignal) {
  if (!requestSchema.safeParse(req).success)
    throw new Failure("INVALID_ARGUMENT", 2);
  const git = repositoryGit(req.repository!, { localOnly: true });
  if (git(["rev-parse", "--show-prefix"]).toString().trim())
    throw new Failure(
      "INVALID_DEPLOY_TARGET",
      2,
      "Specify the blog repository root",
    );
  const snapshot = await captureDeployment(req.outDir!, signal);
  const report = compare(snapshot, req.repository!, req.branch!);
  let baseline;
  try {
    const entry = git([
      "ls-tree",
      report.commit,
      "--",
      "content.bundle.json",
    ]).toString();
    if (/^100(?:644|755) blob /.test(entry))
      baseline = parseBundle(
        git(["cat-file", "blob", report.commit + ":content.bundle.json"]),
      );
  } catch {
    /* Unavailable or invalid bundle: retain the independent file report. */
  }
  const articles = baseline
    ? compareArticles(baseline, currentBundle(snapshot))
    : null;
  cancelled(signal);
  const ok = report.conflict.length === 0;
  return envelopeSchema.parse({
    schemaVersion: 1,
    command: "compare-site",
    ok,
    exitCode: ok ? 0 : 3,
    effect: "none",
    configVersion: null,
    data: { ...report, articles, buildId: snapshot.buildId },
    diagnostics: ok
      ? []
      : [diag("DEPLOY_CONFLICT", "error", "Review conflicting site paths")],
  });
}
