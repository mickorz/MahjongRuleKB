// Intake 上传区（_inbox）文件读写：第 1 步只落文件，不绑定玩法。
//
// 为什么单独一层：1.1 写入、1.4 读取并移走，两个节点都只碰文件、不碰状态，
// 放 shared/ 免得两个节点互相 import。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** 未归属玩法的上传区：第 1 步只上传，判定基线后才移进变体目录 */
export const INBOX_DIR = "rulebook/sources/_inbox";

const MAX_INBOX_BYTES = 5 * 1024 * 1024;

export interface InboxFile {
  name: string;
  path: string;
  bytes: number;
}

/** 文件名消毒：只留 basename，禁止路径与非法字符 */
export function safeDocName(raw: string): string {
  const base = String(raw ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, "_").trim();
  if (!cleaned) throw new Error("文件名是空的");
  if (!/\.(md|txt)$/i.test(cleaned)) throw new Error(`只支持 .md / .txt 需求文档，收到：${cleaned}`);
  return cleaned;
}

export function listInbox(kbRoot: string): InboxFile[] {
  const dir = join(resolve(kbRoot), INBOX_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /\.(md|txt)$/i.test(name))
    .map((name) => ({
      name,
      path: `${INBOX_DIR}/${name}`,
      bytes: statSync(join(dir, name)).size,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 第 1 步上传：只落到 _inbox，不绑定玩法 */
export function saveInboxDoc(kbRoot: string, input: { fileName: string; bytes: Buffer }): InboxFile {
  const name = safeDocName(input.fileName);
  if (input.bytes.length === 0) throw new Error("文档是空的");
  if (input.bytes.length > MAX_INBOX_BYTES) throw new Error(`文档超过 ${Math.round(MAX_INBOX_BYTES / 1024 / 1024)}MB，请先拆分`);
  const dir = join(resolve(kbRoot), INBOX_DIR);
  mkdirSync(dir, { recursive: true });
  const text = input.bytes.toString("utf8").replace(/\r\n/g, "\n");
  writeFileSync(join(dir, name), text, "utf8");
  return { name, path: `${INBOX_DIR}/${name}`, bytes: Buffer.byteLength(text, "utf8") };
}

export function readInboxDoc(kbRoot: string, fileName: string): { name: string; text: string } {
  const name = safeDocName(fileName);
  const file = join(resolve(kbRoot), INBOX_DIR, name);
  if (!existsSync(file)) throw new Error(`_inbox 里没有这个文档：${name}`);
  return { name, text: readFileSync(file, "utf8") };
}

/** 清掉 _inbox 里的一篇（界面“重新上传”用） */
export function removeInboxDoc(kbRoot: string, fileName: string): void {
  const name = safeDocName(fileName);
  rmSync(join(resolve(kbRoot), INBOX_DIR, name), { force: true });
}
