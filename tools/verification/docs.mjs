import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import { toString } from "mdast-util-to-string";
import GithubSlugger from "github-slugger";
import {
  configSchema,
  envelopeSchema,
  parseJson,
} from "../../dist/packages/content-contract/src/index.js";
import { desktopRelease } from "../../dist/packages/content-contract/src/desktop.js";

const schemas = new Map([
  ["config", configSchema],
  ["publication", configSchema.shape.publication],
  ["site", configSchema.shape.site.partial().strict()],
  ["address", configSchema.shape.site.shape.address],
  ["envelope", envelopeSchema],
]);

function* nodes(tree) {
  yield tree;
  for (const child of tree.children ?? []) yield* nodes(child);
}

function commandsFromHelp(help) {
  const commands = new Map();
  for (const line of help.trim().split(/\r?\n/).slice(1)) {
    const [first, second] = line.split(" ");
    const names = ["content", "github", "comments"].includes(first)
      ? second.split("|").map((action) => first + " " + action)
      : [first];
    for (const name of names)
      commands.set(name, new Set(line.match(/--[\w-]+/g)));
  }
  return commands;
}

// Parse examples as data. Only the fixed --help invocation below runs.
function checkCommand(line, scripts, commands, report) {
  for (const match of line.matchAll(
    /\bpnpm\s+(?:--silent\s+)?(run\s+)?([a-z][\w:.-]*)/gi,
  )) {
    const [, run, script] = match;
    if (!run && ["install", "exec", "dlx"].includes(script)) continue;
    if (!Object.hasOwn(scripts, script)) {
      report("Unknown package script: " + script);
      continue;
    }
    if (script !== "corkoro") continue;
    const args = line
      .slice(match.index + match[0].length)
      .trim()
      .split(/[。，；]|\s+(?:&&|\|\||;|\|)\s+/)[0];
    const [first, second] = args.split(/\s+/);
    if (!first || first === "--help" || first === "--version") continue;
    const command = ["content", "github", "comments"].includes(first)
      ? first + " " + second
      : first;
    const options = commands.get(command);
    if (!options) report("Unknown CLI command: " + command);
    else
      for (const option of args.match(/--[a-z][\w-]*/gi) ?? []) {
        if (option !== "--help" && !options.has(option))
          report("Unknown option for " + command + ": " + option);
      }
  }
}

export function checkDocs(paths, read, scripts, help) {
  const commands = commandsFromHelp(help);
  const targets = new Set(paths);
  const headings = new Map();
  const errors = [];
  const references = [];
  let examples = 0;
  for (const file of paths) {
    for (let dir = posix.dirname(file); dir !== "."; dir = posix.dirname(dir))
      targets.add(dir);
    if (/^(tests\/fixtures\/vault|examples)\/.*\.config\.json$/.test(file)) {
      validate(file, 1, "config", read(file));
      continue;
    }
    if (
      !file.endsWith(".md") ||
      (file.startsWith("tests/fixtures/") && !file.endsWith("/README.md"))
    )
      continue;
    const tree = fromMarkdown(read(file));
    const slugger = new GithubSlugger();
    const anchors = new Set();
    headings.set(file, anchors);
    for (const node of nodes(tree)) {
      const line = node.position.start.line;
      const report = (message) =>
        errors.push(file + ":" + line + " " + message);
      if (node.type === "heading") anchors.add(slugger.slug(toString(node)));
      if (["image", "link", "definition"].includes(node.type)) {
        const url = node.url;
        if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) continue;
        try {
          const [path, fragment] = url.split("#", 2);
          const name = decodeURIComponent(path.split("?")[0]);
          const target = name
            ? posix.join(posix.dirname(file), name).replace(/\/$/, "")
            : file;
          references.push({
            target,
            fragment: decodeURIComponent(fragment ?? ""),
            report,
            url,
          });
        } catch {
          report("Invalid URL encoding: " + url);
        }
      }
      if (node.type === "code" && node.lang === "json")
        validate(file, line, node.meta ?? "config", node.value);
      if (
        node.type === "inlineCode" ||
        node.type === "text" ||
        (node.type === "code" &&
          ["powershell", "sh", "bash"].includes(node.lang))
      ) {
        for (const [index, text] of node.value.split("\n").entries())
          checkCommand(text, scripts, commands, (error) =>
            errors.push(
              file +
                ":" +
                (line + index + Number(node.type === "code")) +
                " " +
                error,
            ),
          );
      }
    }
  }
  for (const { target, fragment, report, url } of references) {
    if (!targets.has(target)) report("Broken local link: " + url);
    else if (
      fragment &&
      headings.has(target) &&
      !headings.get(target).has(fragment)
    )
      report("Unknown heading: " + url);
  }
  return {
    errors,
    documents: headings.size,
    links: references.length,
    examples,
  };

  function validate(file, line, name, bytes) {
    examples++;
    const schema = schemas.get(name);
    const at = file + ":" + line;
    if (!schema) return errors.push(at + " Unknown JSON schema: " + name);
    try {
      const result = schema.safeParse(parseJson(Buffer.from(bytes)));
      if (!result.success)
        for (const issue of result.error.issues)
          errors.push(
            at +
              " Invalid " +
              name +
              " " +
              issue.path.join(".") +
              ": " +
              issue.message,
          );
    } catch {
      errors.push(at + " Invalid JSON or duplicate key");
    }
  }
}

if (import.meta.main) {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const help = execFileSync(
    process.execPath,
    ["dist/tools/cli/src/main.js", "--help"],
    { encoding: "utf8" },
  );
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const result = checkDocs(files, readFileSync, pkg.scripts, help);
  const { version } = desktopRelease;
  for (const [file, marker] of [
    ["README.md", "源码版 " + version],
    ["docs/obsidian-plugin-guide.md", "源码桌面包 " + version],
    ["docs/obsidian-plugin-guide.md", "corkoro-desktop-" + version + ".zip"],
  ]) {
    if (!readFileSync(file, "utf8").includes(marker))
      result.errors.push(file + " Expected current release: " + marker);
  }
  if (result.errors.length) {
    console.error(result.errors.join("\n"));
    process.exitCode = 1;
  } else console.log(JSON.stringify(result));
}
