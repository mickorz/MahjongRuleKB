// Game Spec Fingerprint v1 — GAME_SPEC 需求基座确定性指纹
//
// 规范 game-spec-fingerprint-v1：
//   1. 递归遍历 GAME_SPEC 下所有正式文件
//   2. 排除 _audit/**（过程审计证据）、DOCUMENT_AUDIT.md（生成方自评，口径待裁决 H10）、临时文件
//   3. 路径统一为相对路径（POSIX /）
//   4. 文件按路径字典序排序
//   5. 对每个文件计算 SHA256
//   6. 清单行 = `${sha256}  ${path}\n`（sha256sum 风格），拼接后计算总 SHA256 即 fingerprint
//
// 排除过程证据 ≠ 排除需求质量信息：REQUIREMENT_ATOMICITY_AUDIT.md 虽名含 Audit，
// 属正式需求编号与原子性定义，纳入；_audit/ 下的过程审计报告才是排除对象。
// 同一份 GAME_SPEC 多次独立审计，只要正式需求内容不变，fingerprint 不变。
//
// 用法：
//   node spec-fingerprint.mjs --spec <GAME_SPEC 目录> [--source <源码目录>] [--out <manifest 路径>]
//   node spec-fingerprint.mjs --spec <GAME_SPEC 目录> --verify [<manifest 路径>]
import { createHash } from 'node:crypto';
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const sha256 = buf => createHash('sha256').update(buf).digest('hex');

// v1 排除规则（固化：修改需升版 algorithm）
const EXCLUDE_RULES = [
  { test: p => p === '_audit' || p.startsWith('_audit/'), reason: '过程审计/评审证据（REQUIREMENT_AUDIT_*、复核报告、指纹清单自身），不属于需求事实源' },
  { test: p => p === 'DOCUMENT_AUDIT.md', reason: '生成方自评报告；统计口径待裁决（H10），不影响需求指纹' },
  { test: p => /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|(~|\.(tmp|swp|bak))$/i.test(p), reason: '临时/系统文件' },
];

function walkFiles(root, rel = '') {
  const out = [];
  for (const name of readdirSync(path.join(root, rel))) {
    const r = rel ? `${rel}/${name}` : name;
    const st = statSync(path.join(root, r));
    if (st.isDirectory()) out.push(...walkFiles(root, r));
    else out.push({ rel: r, bytes: st.size });
  }
  return out;
}

function fingerprintDir(dir, { excludes = EXCLUDE_RULES } = {}) {
  const all = walkFiles(dir);
  const included = [];
  const excluded = [];
  for (const f of all.sort((a, b) => a.rel < b.rel ? -1 : 1)) {
    const rule = excludes.find(r => r.test(f.rel));
    if (rule) { excluded.push({ path: f.rel, reason: rule.reason }); continue; }
    included.push({ path: f.rel, sha256: sha256(readFileSync(path.join(dir, f.rel))), bytes: f.bytes });
  }
  const list = included.map(f => `${f.sha256}  ${f.path}\n`).join('');
  return { fingerprint: sha256(Buffer.from(list, 'utf8')), included, excluded, list };
}

function sourceFingerprint(dir) {
  const { included, fingerprint } = fingerprintDir(dir, { excludes: [
    { test: p => /(^|\/)(\.DS_Store|Thumbs\.db)$|~$|\.tmp$/i.test(p), reason: '临时文件' },
  ] });
  return { fingerprint, files: included.length, bytes: included.reduce((s, f) => s + f.bytes, 0) };
}

function parseArgs(argv) {
  const val = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  return { spec: val('--spec'), source: val('--source'), out: val('--out'), verify: argv.includes('--verify'), verifyPath: val('--verify') };
}

const args = parseArgs(process.argv.slice(2));
if (!args.spec) { console.error('用法: node spec-fingerprint.mjs --spec <GAME_SPEC 目录> [--source <源码目录>] [--out <manifest>] | --verify [<manifest>]'); process.exit(2); }

const specDir = path.resolve(args.spec);
if (!existsSync(specDir)) { console.error(`GAME_SPEC 目录不存在: ${specDir}`); process.exit(2); }

const verifyManifest = args.verify
  ? (args.verifyPath || path.join(specDir, '_audit', 'fingerprint-manifest.json'))
  : null;

if (verifyManifest) {
  if (!existsSync(verifyManifest)) { console.error(`manifest 不存在: ${verifyManifest}`); process.exit(2); }
  const m = JSON.parse(readFileSync(verifyManifest, 'utf8'));
  const now = fingerprintDir(specDir);
  const okFp = now.fingerprint === m.fingerprint;
  const pathChanged = now.included.length !== m.included.length
    || now.included.some((f, i) => m.included[i]?.path !== f.path || m.included[i]?.sha256 !== f.sha256);
  console.log(`算法: ${m.algorithm}`);
  console.log(`状态: ${m.status}`);
  console.log(`fingerprint: ${okFp ? '一致' : `不一致\n  manifest: ${m.fingerprint}\n  当前:     ${now.fingerprint}`}`);
  if (!okFp || pathChanged) {
    const mSet = new Map(m.included.map(f => [f.path, f.sha256]));
    const nSet = new Map(now.included.map(f => [f.path, f.sha256]));
    for (const [p, h] of nSet) if (mSet.get(p) !== h) console.log(`  变更/新增: ${p} ${mSet.has(p) ? mSet.get(p).slice(0, 12) : '(新增)'} -> ${h.slice(0, 12)}`);
    for (const p of mSet.keys()) if (!nSet.has(p)) console.log(`  删除: ${p}`);
    process.exit(1);
  }
  process.exit(0);
}

// 生成模式
const spec = fingerprintDir(specDir);
const source = args.source && existsSync(path.resolve(args.source)) ? sourceFingerprint(path.resolve(args.source)) : null;

const manifest = {
  algorithm: 'game-spec-fingerprint-v1',
  status: 'provisional', // H1~H9、H12 裁决后升 frozen
  generatedAt: new Date().toISOString(),
  fingerprint: spec.fingerprint,
  includedCount: spec.included.length,
  included: spec.included,
  excludedRules: EXCLUDE_RULES.map(r => ({ reason: r.reason })),
  excludedCount: spec.excluded.length,
  excluded: spec.excluded,
  ...(source ? { source: { path: path.resolve(args.source), ...source } } : {}),
  notes: [
    'fingerprint 覆盖 GAME_SPEC 正式需求文档；_audit/** 与 DOCUMENT_AUDIT.md 不参与（长期版本管理规范）。',
    'provisional 原因：H1~H9、H12（REQ-BASE 编号收缩/归属/存根扩写/行号重测）尚未裁决，裁决后重算并升 frozen。',
    '本清单自身位于 _audit/ 下，不参与 fingerprint 计算（避免循环依赖）。',
  ],
};

const outPath = args.out || path.join(specDir, '_audit', 'fingerprint-manifest.json');
writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`fingerprint(game-spec-fingerprint-v1) = ${spec.fingerprint}`);
console.log(`纳入 ${spec.included.length} 个文件 / 排除 ${spec.excluded.length} 个（规则见 manifest.excludedRules）`);
if (source) console.log(`source = ${source.fingerprint}（${source.files} 文件 / ${(source.bytes / 1048576).toFixed(1)} MB）`);
console.log(`状态: ${manifest.status}（H1~H9、H12 裁决后升 frozen）`);
console.log(`manifest → ${outPath}`);
