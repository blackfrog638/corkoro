import { mkdir, copyFile, writeFile } from "node:fs/promises";
import manifest from "./manifest.template.json" with { type: "json" };
import { desktopRelease } from "../../packages/content-contract/src/desktop.ts";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const directory = new URL("./dist/corkoro/", import.meta.url);
await mkdir(directory, { recursive: true });
await build({
  entryPoints: [fileURLToPath(new URL("./src/main.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("main.js", directory)),
  bundle: true,
  platform: "node",
  mainFields: ["module", "main"],
  external: ["obsidian", "electron"],
  format: "cjs",
  target: "es2021",
  minify: true,
});
await writeFile(
  new URL("manifest.json", directory),
  JSON.stringify({ ...manifest, version: desktopRelease.version }, null, 2) +
    "\n",
);
await copyFile(
  new URL("styles.css", import.meta.url),
  new URL("styles.css", directory),
);
