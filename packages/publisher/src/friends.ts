import { friendEntry } from "../../content-contract/src/index.js";
import { Failure } from "./errors.js";
import { parseMarkdown } from "./markdown.js";

export function parseFriends(bytes: Buffer, source: string) {
  function invalid(message: string, line = 1): never {
    throw new Failure("INVALID_FRIENDS", 3, `${source}:${line} ${message}`);
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return invalid("友链文件需要使用 UTF-8 编码。");
  }
  const { tree } = parseMarkdown(text, "markdown");
  const blocks = tree.children.filter(
    (n) => n.type !== "heading" && n.type !== "yaml",
  );
  const table = blocks[0];
  if (blocks.length !== 1 || table?.type !== "table")
    return invalid("友链文件应包含一张表格，列为名称、网址、简介、头像。");
  const rows = table.children.map((row, i) => {
    const line = row.position!.start.line;
    if (row.children.length !== 4)
      invalid("请保留四列，空白单元格也要保留。", line);
    const cells = row.children.map((cell, column) => {
      const node = cell.children[0];
      if (i && cell.children.length === 1) {
        if (column === 1 && node?.type === "link") return node.url;
        if (column === 3 && node?.type === "image") return node.url;
      }
      return cell.children
        .map((n) =>
          n.type === "text"
            ? n.value
            : invalid("请使用纯文本填写单元格。", line),
        )
        .join("")
        .trim();
    });
    return { cells, line };
  });
  if (rows[0]?.cells.join("|") !== "名称|网址|简介|头像")
    invalid("表头应依次为名称、网址、简介、头像。");
  return rows
    .slice(1)
    .map(({ cells: [name, url, description, image], line }) => {
      const avatar = image?.replace(/^!\[\[([^|]+)(?:\|[1-9]\d*)?\]\]$/u, "$1");
      if (avatar && /^(?:[\\/]|.*:)/u.test(avatar))
        invalid("头像应为相对友链文件的本地路径。", line);
      const result = friendEntry.safeParse({
        name,
        url,
        ...(description ? { description } : {}),
        ...(avatar ? { avatar } : {}),
      });
      if (!result.success)
        invalid("请核对友链名称、HTTP(S) 网址及头像路径。", line);
      return { value: result.data, line };
    });
}
