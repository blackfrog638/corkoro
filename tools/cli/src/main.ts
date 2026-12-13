import { desktopRelease } from "../../../packages/content-contract/src/desktop.js";

// Keep the preflight inexpensive. Each plugin call checks the selected CLI
// before passing any Vault paths, remote operations or moderation credentials.
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--version") {
  process.stdout.write(desktopRelease.version + "\n");
} else if (
  args.length === 2 &&
  args[0] === "capabilities" &&
  args[1] === "--json"
) {
  process.stdout.write(JSON.stringify(desktopRelease) + "\n");
} else {
  await import("./commands.js");
}
