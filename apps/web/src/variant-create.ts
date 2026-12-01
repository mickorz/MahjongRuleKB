// 新建玩法变体：在 <工作区>/rulebook/specs/variants/<name>/ 下建最小骨架
//
// 为什么需要：接入桐庐/淳安/绍兴时，用户必须手工建 manifest + 目录，
// 容易漏 base.version 锁定（编译器会直接报错）。
// 这里一次性建对：manifest 锁定当前基座版本、config 留空、目录按需创建。
//
// 边界：本文件在 apps 层（允许 I/O）。不动基座、不生成规则卡（那由需求分析产出）。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { WORKSPACE_META } from "../../../packages/compiler/src/paths.ts";

export interface CreateVariantResult {
  variant: string;
  dir: string;
  base: { ruleset_id: string; version: string };
  created: boolean;
}

const VARIANT_NAME = /^[a-z][a-z0-9-]*$/;

/** 读杭州基座的 ruleset_id / version（manifest 是唯一事实源） */
function readBaseManifest(kbRoot: string): { ruleset_id: string; version: string } | undefined {
  const file = join(kbRoot, "rulebook", "specs", "base", "hangzhou", "manifest.yaml");
  if (!existsSync(file)) return undefined;
  const text = readFileSync(file, "utf8");
  const id = /ruleset_id:\s*(\S+)/.exec(text)?.[1];
  const version = /^version:\s*(\S+)/m.exec(text)?.[1];
  if (!id || !version) return undefined;
  return { ruleset_id: id, version };
}

/**
 * 创建变体骨架。
 * 已存在 → 返回 created:false（幂等，不报错，方便重复点击）。
 */
export function createVariantSkeleton(kbRoot: string, variant: string): CreateVariantResult {
  const name = variant.trim().toLowerCase();
  if (!VARIANT_NAME.test(name)) {
    throw new Error("玩法目录名只能用「小写字母、数字、连字符」，且字母开头（如 tonglu / chun-an）");
  }
  if (name === "hangzhou") throw new Error("hangzhou 是基座，不能作为变体新建");

  const base = readBaseManifest(kbRoot);
  if (!base) throw new Error("读不到杭州基座 manifest，无法锁定基座版本");

  const variantDir = join(kbRoot, "rulebook", "specs", "variants", name);

  // 幂等：已存在就不重建（避免覆盖用户已写的卡）
  if (existsSync(join(variantDir, "manifest.yaml"))) {
    return { variant: name, dir: `rulebook/specs/variants/${name}`, base, created: false };
  }

  mkdirSync(variantDir, { recursive: true });

  // manifest：base 必须锁定当前杭州版本，否则 compileVariant 会拒绝
  writeFileSync(
    join(variantDir, "manifest.yaml"),
    [
      `ruleset_id: ${name}-friends-4p`,
      "version: 0.1.0",
      "kind: variant",
      "base:",
      `  ruleset_id: ${base.ruleset_id}`,
      `  version: ${base.version}`,
      "scope:",
      "  player_count: 4",
      "  room_type: friends",
      `sources:`,
      `  - rulebook/sources/${name}/`,
      "note: 由需求分析新建，规则卡待导入资料后生成",
      "",
    ].join("\n"),
    "utf8",
  );

  // config 用空列表：validate 与 compiler 都接受，用户后续加条目
  writeFileSync(join(variantDir, "config.yaml"), "[]\n", "utf8");

  // 目录不预建：validate 只扫实际存在的 .md，空目录反而让人困惑
  // sources 目录建出来，方便导入时直接落盘
  mkdirSync(join(kbRoot, "rulebook", "sources", name), { recursive: true });

  // 登记到 workspace.json 的 variants（需求分析的下拉就是读它）
  const metaFile = join(kbRoot, WORKSPACE_META);
  if (existsSync(metaFile)) {
    const meta = JSON.parse(readFileSync(metaFile, "utf8")) as { variants?: string[] };
    const variants = Array.isArray(meta.variants) ? meta.variants : [];
    if (!variants.includes(name)) {
      meta.variants = [...variants, name];
      writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`, "utf8");
    }
  }

  return { variant: name, dir: `rulebook/specs/variants/${name}`, base, created: true };
}
