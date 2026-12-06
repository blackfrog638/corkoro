import path from "node:path";
import { SaxesParser } from "saxes";
import { Failure } from "./errors.js";

const svgElements = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "title",
  "desc",
  "text",
  "tspan",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
]);
const svgAttributes = new Set([
  "xmlns",
  "width",
  "height",
  "viewBox",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill-rule",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "transform",
  "font-size",
  "text-anchor",
  "dx",
  "dy",
  "preserveAspectRatio",
]);

// Normalize only at capture. Validation of sealed bundles never mutates bytes.
export async function captureImage(filename: string, input: Buffer) {
  let bytes = input;
  if ([".jpg", ".jpeg"].includes(path.extname(filename).toLowerCase())) {
    if (input[0] !== 255 || input[1] !== 216 || input[2] !== 255)
      throw new Failure("UNSUPPORTED_ASSET", 3, "JPEG 文件头无效。");
    const { default: sharp } = await import("sharp");
    try {
      bytes = await sharp(input, {
        failOn: "warning",
        limitInputPixels: 50_000_000,
      })
        .autoOrient()
        .jpeg({ quality: 92 })
        .toBuffer();
    } catch {
      throw new Failure(
        "UNSUPPORTED_ASSET",
        3,
        "JPEG 无法完整解码或超过 5000 万像素。",
      );
    }
  }
  validateAsset(filename, bytes);
  return bytes;
}

export function validateAsset(filename: string, bytes: Buffer): void {
  const reject = () => {
    throw new Failure("UNSUPPORTED_ASSET", 3);
  };
  const ext = path.extname(filename).toLowerCase();
  // Raster header checks identify supported formats; they are not a full image decoder.
  if (
    ext === ".png" &&
    bytes.length >= 33 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString("ascii", 12, 16) === "IHDR"
  )
    return;
  if (
    [".jpg", ".jpeg"].includes(ext) &&
    bytes.length >= 4 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes.at(-2) === 255 &&
    bytes.at(-1) === 217
  )
    return;
  if (
    ext === ".gif" &&
    bytes.length >= 14 &&
    ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6)) &&
    bytes.at(-1) === 59
  )
    return;
  if (
    ext === ".webp" &&
    bytes.length >= 20 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP" &&
    bytes.readUInt32LE(4) + 8 === bytes.length
  )
    return;
  if (ext !== ".svg") return reject();
  try {
    const parser = new SaxesParser({ xmlns: true });
    let root = false;
    const gradients = new Set<string>(),
      references = new Set<string>();
    parser.on("opentag", (tag) => {
      if (!root && tag.name !== "svg") reject();
      root = true;
      if (
        !svgElements.has(tag.name) ||
        tag.uri !== "http://www.w3.org/2000/svg"
      )
        reject();
      for (const [key, attr] of Object.entries(tag.attributes)) {
        const gradient =
          tag.name === "linearGradient" || tag.name === "radialGradient";
        if (gradient && key === "id") {
          if (
            !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(attr.value) ||
            gradients.has(attr.value)
          )
            reject();
          gradients.add(attr.value);
          continue;
        }
        if (
          !svgAttributes.has(key) &&
          !(
            gradient &&
            [
              "gradientUnits",
              "gradientTransform",
              "spreadMethod",
              "fx",
              "fy",
              "fr",
            ].includes(key)
          ) &&
          !(
            tag.name === "stop" &&
            ["offset", "stop-color", "stop-opacity"].includes(key)
          )
        )
          reject();
        if (
          (key === "fill" || key === "stroke") &&
          !gradient &&
          tag.name !== "stop"
        ) {
          const match = /^url\(#([A-Za-z_][A-Za-z0-9_.-]*)\)$/.exec(attr.value);
          if (match) {
            references.add(match[1]!);
            continue;
          }
        }
        if (key === "xmlns") {
          if (attr.value !== "http://www.w3.org/2000/svg") reject();
        } else if (/[&<>\\]|url\s*\(|[a-z][a-z0-9+.-]*:/i.test(attr.value))
          reject();
      }
    });
    parser.on("doctype", reject);
    parser.on("processinginstruction", reject);
    parser.on("error", reject);
    parser
      .write(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
      .close();
    if (!root || [...references].some((id) => !gradients.has(id))) reject();
  } catch {
    reject();
  }
}
