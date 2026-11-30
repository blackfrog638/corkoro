import { mkdir, copyFile } from "node:fs/promises";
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
for (const name of ["manifest.json", "styles.css"]) {
  await copyFile(new URL(name, import.meta.url), new URL(name, directory));
}
