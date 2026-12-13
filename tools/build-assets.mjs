import { mkdir, copyFile, readdir } from "node:fs/promises";
import { migrationFiles } from "../dist/apps/api/src/local-database.js";

const files = (await readdir("apps/api/migrations"))
  .filter((name) => name.toLowerCase().endsWith(".sql"))
  .sort();
if (
  !files.length ||
  files.length !== migrationFiles.length ||
  files.some(
    (name, index) =>
      name !== migrationFiles[index] ||
      !name.startsWith(String(index + 1).padStart(4, "0") + "_"),
  )
)
  throw new Error(
    "检查 apps/api/migrations 与 migrationFiles 的文件名、顺序和连续编号",
  );
await mkdir("dist/packages/publisher/native", { recursive: true });
await copyFile(
  "packages/publisher/native/windows-transaction.ps1",
  "dist/packages/publisher/native/windows-transaction.ps1",
);
await copyFile(
  "packages/publisher/native/posix-transaction.py",
  "dist/packages/publisher/native/posix-transaction.py",
);
await mkdir("dist/apps/api/migrations", { recursive: true });
for (const name of migrationFiles)
  await copyFile(
    "apps/api/migrations/" + name,
    "dist/apps/api/migrations/" + name,
  );
