// 最小 ZIP 读写（只用 node:zlib，不引第三方依赖）：够用即可——导出工作区、导入他人分享的包。
// 支持：写入（deflate 压缩，目录隐含在路径里）、读取（store / deflate 两种方法，含 data descriptor）。
// 不支持：加密、zip64（>4GB）、多卷、符号链接。这几样在工作区导出场景用不到。
import { deflateRawSync, inflateRawSync } from "node:zlib";

/** CRC-32 查表（ZIP 必需） */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** DOS 时间/日期（ZIP 用），基于当前时间即可 */
function dosDateTime(date = new Date()): { time: number; date: number } {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const d = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: d };
}

export interface ZipEntryInput {
  /** 包内路径，正斜杠 */
  path: string;
  data: Buffer;
}

/** 打包成 zip Buffer */
export function createZip(entries: ReadonlyArray<ZipEntryInput>): Buffer {
  const { time, date } = dosDateTime();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.path.replaceAll("\\", "/"), "utf8");
    const crc = crc32(entry.data);
    const compressed = deflateRawSync(entry.data);
    // 压缩反而更大时用 store（小文本文件常见）
    const useDeflate = compressed.length < entry.data.length;
    const body = useDeflate ? compressed : entry.data;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // 签名
    local.writeUInt16LE(20, 4); // 解压所需版本
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra len

    locals.push(local, name, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // 签名
    central.writeUInt16LE(20, 4); // 创建版本
    central.writeUInt16LE(20, 6); // 解压版本
    central.writeUInt16LE(0, 8); // flags
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // disk
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42); // 本地头偏移
    centrals.push(central, name);

    offset += local.length + name.length + body.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, eocd]);
}

/** 从 zip Buffer 读出全部文件（忽略目录条目） */
export function readZip(buffer: Buffer): ZipEntryInput[] {
  // 从尾部找 EOCD（注释最长 65535）
  let eocdPos = -1;
  const minPos = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minPos; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new Error("不是有效的 zip（找不到中央目录结尾）");

  const count = buffer.readUInt16LE(eocdPos + 10);
  let centralOffset = buffer.readUInt32LE(eocdPos + 16);
  if (centralOffset === 0xffffffff) throw new Error("不支持 zip64");

  const out: ZipEntryInput[] = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(centralOffset) !== 0x02014b50) throw new Error("zip 中央目录损坏");
    const method = buffer.readUInt16LE(centralOffset + 10);
    const compressedSize = buffer.readUInt32LE(centralOffset + 20);
    const uncompressedSize = buffer.readUInt32LE(centralOffset + 24);
    const nameLen = buffer.readUInt16LE(centralOffset + 28);
    const extraLen = buffer.readUInt16LE(centralOffset + 30);
    const commentLen = buffer.readUInt16LE(centralOffset + 32);
    const localOffset = buffer.readUInt32LE(centralOffset + 42);
    const name = buffer.subarray(centralOffset + 46, centralOffset + 46 + nameLen).toString("utf8");
    centralOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue; // 目录条目

    // 本地头：名称与 extra 长度可能与中央目录不同，必须按本地头取数据起点
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`zip 条目损坏：${name}`);
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;

    // 有些工具不写中央目录的 size（flags bit3 用 data descriptor），此处以中央目录为准
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) {
      out.push({ path: name, data: Buffer.from(raw) });
    } else if (method === 8) {
      const inflated = inflateRawSync(raw);
      if (uncompressedSize && inflated.length !== uncompressedSize) {
        throw new Error(`zip 条目长度不符：${name}`);
      }
      out.push({ path: name, data: inflated });
    } else {
      throw new Error(`不支持的压缩方法 ${method}：${name}`);
    }
  }
  return out;
}
