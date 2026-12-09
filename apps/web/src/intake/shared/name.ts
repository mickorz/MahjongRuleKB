// 名称清洗：模型给的名字常带「需求/初版」后缀、可能整句中文，这里统一收拾干净。
//
// 为什么放 shared/：1.2 模型输出、1.3 人工输入、UI 回填都用同一套规则，
// 三个地方各写一份必然漂移。

/**
 * 工作区名清洗：去掉「需求/初版/文档/开发」这类文档味后缀，限长 20 字。
 * 模型可能给「曲靖飞小鸡麻将好友房玩法开发需求（初版）」这种，直接当名字太长也不像名字。
 */
export function sanitizeWorkspaceName(raw: unknown): string | undefined {
  let name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) return undefined;
  // 去掉括号补充（「（初版）」「(V2)」这类不是名字的一部分）
  name = name.replace(/（[^）]*）/g, "").replace(/\([^)]*\)/g, "").trim();
  // 玩法名基本都长成「xxx麻将」：以「麻将」为界截断，后面的「差异/好友房玩法/规则」一律不要
  const mahjongAt = name.indexOf("麻将");
  if (mahjongAt >= 0) name = name.slice(0, mahjongAt + 2);
  // 没有「麻将」结尾的，再把文档味尾词去掉
  name = name
    .replace(/(开发)?需求文档?|需求|差异|改动|规则说明|规则|玩法说明|玩法|初版|终版|v\d+(\.\d+)*$/gi, "")
    .trim()
    .replace(/[\s\-_/]+$/g, "");
  if (!name) return undefined;
  return Array.from(name).slice(0, 20).join("").trim() || undefined;
}

/**
 * 玩法目录名清洗：玩具目录必须是 [a-z][a-z0-9-]*（服务端 createVariantSkeleton 的硬要求）。
 * 模型可能给「曲靖飞小鸡」这种中文——那就清洗成空，让界面回落到文件名推导或让人手填。
 */
export function sanitizeGameSlug(raw: unknown): string | undefined {
  const value = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!value || !/^[a-z][a-z0-9-]*$/.test(value)) return undefined;
  return value.slice(0, 20).replace(/-+$/, "") || undefined;
}
