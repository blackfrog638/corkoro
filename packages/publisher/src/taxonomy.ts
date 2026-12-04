import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import type { Config, PlanData } from "../../content-contract/src/index.js";
import { taxonomyLabel } from "../../content-contract/src/taxonomy.js";

export function readTaxonomy(
  yaml: string,
  fields: NonNullable<Config["site"]["taxonomy"]>,
): PlanData["articles"][number]["taxonomy"] {
  const document = parseDocument(yaml, { uniqueKeys: true });
  if (
    document.errors.length ||
    (document.contents && !isMap(document.contents))
  )
    throw new Error("请检查文章开头的 YAML 属性格式。");

  function values(key: string | undefined, multiple: boolean) {
    if (!key) return [];
    const node = document.get(key, true);
    if (node === undefined) return [];
    const result = new Set<string>();
    for (const item of multiple && isSeq(node) ? node.items : [node]) {
      if (isScalar(item) && item.value === null) continue;
      if (!isScalar(item) || typeof item.value !== "string" || item.tag)
        throw new Error(
          `属性 ${key} 应为${multiple ? "文本或文本列表" : "单个文本"}。`,
        );
      const label = item.value.trim().normalize("NFC");
      if (!label) continue;
      if (!taxonomyLabel.safeParse(label).success)
        throw new Error(`请检查属性 ${key} 中的换行或控制字符。`);
      result.add(label);
    }
    return [...result];
  }
  const [category] = values(fields.category, false);
  const tags = values(fields.tags, true);
  if (!category && !tags.length) return;
  return {
    ...(category ? { category } : {}),
    ...(tags.length ? { tags } : {}),
  };
}
