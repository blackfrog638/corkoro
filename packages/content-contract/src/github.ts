import { z } from "zod";

export const githubUrl = z
  .string()
  .regex(
    /^https:\/\/github\.com\/[A-Za-z0-9-]+\/(?!\.{1,2}(?:\.git)?$)[A-Za-z0-9_.-]+\.git$/,
  );
export const gitCommit = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
export const publicationReceipt = z.object({
  repository: z.string(),
  branch: z.string(),
  output: z.string(),
  remote: githubUrl,
  expected: gitCommit,
  commit: gitCommit,
  id: z.string().regex(/^sha256:[a-f0-9]{64}$/),
});
export const githubResults = {
  remotes: z.object({
    remotes: z.array(z.object({ name: z.string(), url: githubUrl })),
  }),
  clone: z.object({ commit: gitCommit }),
  test: z.object({ commit: gitCommit, localCommit: gitCommit }),
  push: z.object({
    stage: z.literal("remote_commit"),
    commit: gitCommit,
    changed: z.boolean(),
  }),
};
