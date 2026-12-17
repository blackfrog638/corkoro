import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import type { Config, PlanData } from "../../content-contract/src/index.js";
import {
  articleDetails,
  taxonomyLabel,
} from "../../content-contract/src/taxonomy.js";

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

  function values(key: string | undefined) {
    if (!key) return [];
    const node = document.get(key, true);
    if (node === undefined) return [];
    const result: string[] = [];
    if (isSeq(node) && node.tag)
      throw new Error(`请检查属性 ${key} 的列表格式。`);
    for (const item of isSeq(node) ? node.items : [node]) {
      if (isScalar(item) && item.value === null) continue;
      if (!isScalar(item) || typeof item.value !== "string" || item.tag)
        throw new Error(`属性 ${key} 应为文本或一维文本列表。`);
      const label = item.value.trim().normalize("NFC");
      if (!label) continue;
      if (!taxonomyLabel.safeParse(label).success)
        throw new Error(`请检查属性 ${key} 中的换行或控制字符。`);
      result.push(label);
    }
    return result;
  }
  const path = values(fields.category);
  const category = path.length > 1 ? path : path[0];
  const tags = [...new Set(values(fields.tags))];
  if (!category && !tags.length) return;
  return {
    ...(category ? { category } : {}),
    ...(tags.length ? { tags } : {}),
  };
}

export function readDetails(
  yaml: string,
  fields: NonNullable<Config["site"]["taxonomy"]>,
) {
  const doc = parseDocument(yaml);
  const result: Record<string, string> = {};
  for (const key of ["date", "summary", "cover", "title"] as const) {
    const field = fields[key];
    if (!field) continue;
    const node = doc.get(field, true);
    if (!node || (isScalar(node) && node.value === null)) continue;
    if (!isScalar(node) || node.tag || typeof node.value !== "string")
      throw new Error(field + " 应为文本或日期。");
    const value = node.value.trim();
    if (value) result[key] = value;
  }
  if (!Object.keys(result).length) return;
  const parsed = articleDetails.safeParse(result);
  if (!parsed.success)
    throw new Error(
      "请检查公开属性 " +
        parsed.error.issues.map((i) => i.path.join(".")).join("、") +
        "，日期格式为 YYYY-MM-DD。",
    );
  return parsed.data;
}
