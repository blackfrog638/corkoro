import { visit } from "jsonc-parser";
// The JSON visitor detects duplicate decoded keys (including escaped spellings).
export function parseJson(bytes: Uint8Array): unknown {
  let input = new TextDecoder("utf-8", { fatal: true })
    .decode(bytes)
    .replace(/^\uFEFF/, "");
  const stack: Set<string>[] = [];
  let invalid = false;
  visit(
    input,
    {
      onObjectBegin: () => {
        stack.push(new Set());
      },
      onObjectProperty: (key) => {
        const set = stack.at(-1)!;
        if (set.has(key)) invalid = true;
        set.add(key);
      },
      onObjectEnd: () => {
        stack.pop();
      },
      onError: () => {
        invalid = true;
      },
    },
    {
      disallowComments: true,
      allowTrailingComma: false,
      allowEmptyContent: false,
    },
  );
  if (invalid) throw new Error("Invalid JSON or duplicate key");
  return JSON.parse(input);
}
