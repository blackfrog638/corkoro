import test from "node:test";
import assert from "node:assert/strict";
import { checkDocs } from "../../tools/verification/docs.mjs";

function verify(markdown, extra = {}) {
  const files = { "docs/guide.md": markdown, ...extra };
  return checkDocs(
    Object.keys(files),
    (path) => Buffer.from(files[path]),
    { "verify:docs": "example", corkoro: "example" },
    "Corkoro local CLI\ncontent add <file> --config <file> --slug <slug> [--json]\ncomments hide|unhide <id> --origin <url> [--json]\n",
  );
}

test("docs resolve Markdown references, encoded paths, duplicate headings and CLI examples", () => {
  const result = verify(
    [
      "# 我的 **文档**",
      "# 我的 文档",
      "[跳转](#我的-文档-1)",
      "[说明][ref] ![图](../images/a%20b.png)",
      "",
      "[ref]: ./other.md#标题",
      "",
      "`pnpm run verify:docs`",
      "pnpm --silent corkoro content add a.md --config c --slug s --json",
      "pnpm corkoro comments unhide 1 --origin url --json",
      "```json publication",
      '{"entries":[]}',
      "```",
    ].join("\n"),
    { "docs/other.md": "# 标题", "images/a b.png": "" },
  );
  assert.deepEqual(result, { errors: [], documents: 2, links: 3, examples: 1 });
});

test("docs report broken paths, headings, scripts, commands and strict schema violations", () => {
  const { errors } = verify(
    [
      "[x](#missing) ![x](missing.png) [外链](https://example.org)",
      "`pnpm run missing`",
      "`pnpm corkoro content unknown`",
      "```powershell",
      "pnpm corkoro content add a.md --unknown",
      "```",
      "```json publication",
      '{"entries":false}',
      "```",
      "```json address",
      '{"base":"/","base":"/"}',
      "```",
    ].join("\n"),
    { "tests/fixtures/vault/网站/example.config.json": "{}" },
  );
  for (const expected of [
    "Unknown heading",
    "Broken local link",
    "Unknown package script",
    "Unknown CLI command",
    "guide.md:5 Unknown option",
    "Invalid publication entries",
    "duplicate key",
    "Invalid config",
  ])
    assert.ok(
      errors.some((msg) => msg.includes(expected)),
      errors.join("\n"),
    );
});
