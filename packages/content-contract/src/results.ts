import { z } from "zod";
import { gitCommit } from "./github.js";

const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const pagesCommit = z.string().regex(/^[a-f0-9]{40}$/);

export const buildResult = z.strictObject({
  buildId: digest,
  outputDirectory: z.string(),
  siteDirectory: z.string().nullable(),
  retainedDirectory: z.string().nullable(),
});

export const previewResult = z.strictObject({
  url: z.url(),
  buildId: digest,
});

export const deployResult = z.strictObject({
  deploymentId: digest,
  branch: z.string().min(1),
  commit: gitCommit,
  stage: z.literal("local_commit"),
});

export const pagesStatus = z
  .strictObject({
    repository: z.string(),
    branch: z.string(),
    expected: pagesCommit,
    liveCommit: pagesCommit.nullable(),
    state: z.enum(["live", "pending", "failed", "superseded", "unknown"]),
  })
  .refine(
    (data) => data.state !== "live" || data.liveCommit === data.expected,
    "A live deployment must match the expected commit",
  );

export type PreviewResult = z.infer<typeof previewResult>;
