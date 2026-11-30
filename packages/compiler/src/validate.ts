// 规则集结构校验：ID、类型、引用闭合、槽位、配置、未决清单。纯函数，不碰磁盘。
import { relative } from "node:path";
import { baseManifestSchema, variantManifestSchema } from "../../schema/src/manifest.ts";
import { requiredSlotsFor } from "../../schema/src/slot-definitions.ts";
import { extractBodyRefs, extractSlots } from "./front-matter.ts";
import type { LoadedRuleset, ValidationError } from "./types.ts";

/** 校验一个规则集，返回错误列表（空数组表示通过） */
export interface ValidateDeps {
  /** 由调用方注入（cli 传 fs.existsSync）；不传则跳过路径存在性检查 */
  fileExists?: (path: string) => boolean;
}

export function validateRuleset(rs: LoadedRuleset, base?: LoadedRuleset, deps: ValidateDeps = {}): ValidationError[] {
  const errs: ValidationError[] = [];
  const push = (file: string, path: string, message: string) => errs.push({ file, path, message });

  // manifest：按显式 kind 选 Schema，不看目录前缀
  const mres = (rs.kind === "variant" ? variantManifestSchema : baseManifestSchema).safeParse(rs.manifest);
  if (!mres.success) for (const i of mres.error.issues) push("manifest.yaml", i.path.join("."), i.message);

  // ID 唯一：规则卡 + 配置项 + UI 配置项
  const seen = new Map<string, string>();
  for (const r of rs.rules) {
    if (seen.has(r.meta.id)) push(relative(rs.dir, r.file), "id", `ID 重复：${r.meta.id} 已在 ${seen.get(r.meta.id)} 定义`);
    seen.set(r.meta.id, relative(rs.dir, r.file));
  }
  for (const c of [...rs.config, ...rs.configUi]) {
    if (seen.has(c.id)) push("config.yaml", "id", `ID 重复：${c.id} 已在 ${seen.get(c.id)} 定义`);
    seen.set(c.id, "config.yaml");
  }

  // 引用目标集合：本规则集内 + （若为 variant）基础规则集内
  const localIds = new Set(seen.keys());
  const baseIds = new Set<string>();
  if (base) {
    for (const r of base.rules) baseIds.add(r.meta.id);
    for (const c of [...base.config, ...base.configUi]) baseIds.add(c.id);
  }

  // 逐卡检查
  for (const r of rs.rules) {
    const file = relative(rs.dir, r.file);
    const meta = r.meta;

    // ID 前缀段与 type 一致
    const seg = meta.id.split("-")[1];
    const expectType = { R: "judgment", T: "timing", N: "counter", M: "record", F: "formula", K: "lookup", P: "settlement", V: "static-ui", I: "interaction", A: "animation" }[seg];
    if (expectType !== meta.type) push(file, "type", `ID 前缀 ${seg} 对应类型 ${expectType}，但 type 字段是 ${meta.type}`);

    // 槽位
    const required = requiredSlotsFor(meta.origin, meta.origin === "variant" ? meta.change_type : undefined, meta.type);
    const have = extractSlots(r.body);
    for (const s of required) if (!have.has(s)) push(file, "body", `缺少必填槽位「${s}」`);

    // 引用闭合
    if (meta.origin === "variant") {
      if (meta.base_rule_ref && !baseIds.has(meta.base_rule_ref)) {
        push(file, "base_rule_ref", `指向的 ${meta.base_rule_ref} 不存在于基础规则集`);
      }
      // W2-4：not_applicable_slots 必须声明真实存在的基础卡槽位，且原因非空
      for (const na of meta.not_applicable_slots ?? []) {
        if (!na.reason.trim()) push(file, "not_applicable_slots", `槽位「${na.slot}」未写原因`);
        if (na.source && deps.fileExists && !deps.fileExists(na.source)) {
          push(file, "not_applicable_slots", `槽位「${na.slot}」的 source 指向不存在的文件：${na.source}`);
        }
      }
      for (const c of meta.compares_to) if (!baseIds.has(c)) push(file, "compares_to", `指向的 ${c} 不存在于基础规则集`);
    }
    for (const d of meta.depends_on) {
      if (!localIds.has(d) && !baseIds.has(d)) push(file, "depends_on", `指向的 ${d} 不存在`);
    }
    for (const b of extractBodyRefs(r.body)) {
      if (!localIds.has(b) && !baseIds.has(b)) push(file, "body", `正文引用的 ${b} 不存在`);
    }
  }

  // 配置项引用
  for (const c of [...rs.config, ...rs.configUi]) {
    if (c.origin === "variant" && c.base_rule_ref && !baseIds.has(c.base_rule_ref)) {
      push("config.yaml", "base_rule_ref", `配置项 ${c.id} 指向的 ${c.base_rule_ref} 不存在于基础规则集`);
    }
  }

  // 未决清单引用
  rs.unresolved.forEach((u, i) => {
    if (!localIds.has(u.card_ref)) push("unresolved.yaml", `[${i}].card_ref`, `指向的 ${u.card_ref} 不存在`);
  });

  return errs;
}
