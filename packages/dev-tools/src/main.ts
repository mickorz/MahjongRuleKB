// 当前模块是不是 node 直接执行的那个文件
// Windows 下 import.meta.url 是 file:///C:/...，直接和 process.argv[1] 拼字符串永远不相等，要用 fileURLToPath。
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function isMain(moduleUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fileURLToPath(moduleUrl) === resolve(entry);
  } catch {
    return false;
  }
}
