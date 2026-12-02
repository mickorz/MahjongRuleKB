// 最小 ZIP 读取器（DOCX / XLSX / PPTX 都是 OPC zip 容器）
//
// 只做「按名字取出解压后的文件内容」：读中央目录 → 定位本地头 → inflateRaw。
// 不支持加密、分卷、ZIP64；遇到这些情况明确报错，不返回半截数据。
import { inflateRawSync } from "node:zlib";

export type ZipErrorCode = "invalid_zip" | "unsupported_zip" | "missing_entry";

export class ZipError extends Error {
  readonly code: ZipErrorCode;

  constructor(code: ZipErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "ZipError";
  }
}

interface Entry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** 单文件解压上限：防压缩炸弹 */
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;

function findEocd(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = Math.max(0, bytes.length - 66_000);
  for (let i = bytes.length - 22; i >= start; i -= 1) {
    if (view.getUint32(i, true) === EOCD) return i;
  }
  throw new ZipError("invalid_zip", "不是有效的 ZIP：找不到中央目录结尾记录");
}

function readEntries(bytes: Uint8Array): Entry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes);
  const count = view.getUint16(eocd + 10, true);
  const dirOffset = view.getUint32(eocd + 16, true);
  if (dirOffset === 0xffffffff) throw new ZipError("unsupported_zip", "不支持 ZIP64");

  const entries: Entry[] = [];
  let cursor = dirOffset;
  const decoder = new TextDecoder("utf-8");
  for (let i = 0; i < count; i += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== CENTRAL) {
      throw new ZipError("invalid_zip", "中央目录损坏");
    }
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    entries.push({ name, method, compressedSize, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export function listZipEntries(bytes: Uint8Array): string[] {
  return readEntries(bytes).map((entry) => entry.name);
}

export function readZipEntry(bytes: Uint8Array, name: string): Uint8Array {
  const entry = readEntries(bytes).find((item) => item.name === name);
  if (!entry) throw new ZipError("missing_entry", `ZIP 内找不到 ${name}`);
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ZipError("unsupported_zip", `不支持的压缩方式 ${entry.method}：${name}`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const local = entry.localOffset;
  if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL) {
    throw new ZipError("invalid_zip", `本地文件头损坏：${name}`);
  }
  const nameLength = view.getUint16(local + 26, true);
  const extraLength = view.getUint16(local + 28, true);
  const dataStart = local + 30 + nameLength + extraLength;
  const data = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.method === 0) {
    if (data.length > MAX_ENTRY_BYTES) throw new ZipError("unsupported_zip", `条目过大：${name}`);
    return data;
  }
  try {
    const inflated = inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
    return new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
  } catch (error) {
    throw new ZipError("invalid_zip", `解压失败：${name}（${(error as Error).message}）`);
  }
}

export function readZipText(bytes: Uint8Array, name: string): string {
  return new TextDecoder("utf-8").decode(readZipEntry(bytes, name));
}
