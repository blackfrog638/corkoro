import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {
  captureImage,
  validateAsset,
} from "../../dist/packages/publisher/src/assets.js";
import { parseMarkdown } from "../../dist/packages/publisher/src/markdown.js";

test("JPEG capture orients pixels, strips trailers and metadata, and rejects disguised files", async () => {
  const image = await sharp({
    create: { width: 3, height: 2, channels: 3, background: "red" },
  })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  const tail = Buffer.from("PRIVATE TRAILER");
  const source = Buffer.concat([image, tail]);
  const result = await captureImage("cover.jpeg", source);
  assert.ok(!result.includes(tail));
  assert.deepEqual(source, Buffer.concat([image, tail]));
  validateAsset("cover.jpg", result);
  const metadata = await sharp(result).metadata();
  assert.equal(metadata.width, 2);
  assert.equal(metadata.height, 3);
  assert.equal(metadata.exif, undefined);
  await assert.rejects(
    captureImage("x.jpg", Buffer.from([255, 216, 255, 217])),
  );
  await assert.rejects(captureImage("x.jpg", Buffer.from("<svg/>")));
  await assert.rejects(
    captureImage("x.jpg", image.subarray(0, image.length - 10)),
  );
});

test("SVG paint references resolve only to unique gradients in the same document", () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(#g)"/><defs><linearGradient id="g"><stop offset="1" stop-color="red"/></linearGradient></defs></svg>';
  const check = (s) => validateAsset("cover.svg", Buffer.from(s));
  check(svg);
  check(svg.replaceAll("linearGradient", "radialGradient"));
  for (const invalid of [
    svg.replace("#g", "https://example.org/#g"),
    svg.replace("#g", "#missing"),
    svg.replace("<defs>", '<defs><radialGradient id="g"/>'),
    svg.replace('id="g"', 'id="g" href="#other"'),
    svg.replace("<path", "<path onload='bad()'"),
  ])
    assert.throws(() => check(invalid));
});

test("math and qualified C++ names stay literal without hiding adjacent links or HTML", () => {
  const formula = String.raw`$[x^{n-1}](\frac{x}{G(x)})^n$`;
  const cpp = "<streambuf::const_buffers_type>";
  const input =
    cpp +
    " " +
    formula +
    " [[note]]\n\n$$\n[[literal]]\n$$\n\n[unsafe](../outside.md) <https://example.org>\n\n<script>bad()</script>";
  const { tree, references } = parseMarkdown(input, "obsidian-markdown");
  assert.deepEqual(
    references.map((r) => r.target),
    ["note", "../outside.md", "https://example.org", "HTML"],
  );
  assert.ok(references.at(-1).unsupported);
  assert.deepEqual(
    tree.children[0].children
      .filter((n) => n.type === "inlineCode" || n.type === "inlineMath")
      .map((n) => [n.type, n.value]),
    [
      ["inlineCode", cpp],
      ["inlineMath", formula.slice(1, -1)],
    ],
  );
  assert.equal(tree.children[1].type, "math");
  assert.equal(tree.children[1].value, "[[literal]]");
});

test("CJK punctuation closes emphasis and double tildes without changing literal examples", () => {
  const { tree, references } = parseMarkdown(
    "试试**括号（注）**后接汉字，~~过去。~~今天。时间 8~9 与 ~路径~。\n\n" +
      "| 列 | 示例 |\n|:---|---:|\n| ~~[[已选]]~~ | `[[忽略]]` |\n" +
      "| ![示例](pic.png) | $[[忽略]]$ |",
    "obsidian-markdown",
  );
  const [intro, table] = tree.children;
  assert.deepEqual(
    intro.children.filter((n) => n.type !== "text").map((n) => n.type),
    ["strong", "delete"],
  );
  assert.ok(intro.children.at(-1).value.includes("8~9 与 ~路径~"));
  assert.equal(table.type, "table");
  assert.deepEqual(table.align, ["left", "right"]);
  assert.deepEqual(
    references.map((r) => [r.target, r.embed, r.line]),
    [
      ["已选", false, 5],
      ["pic.png", true, 6],
    ],
  );
});
