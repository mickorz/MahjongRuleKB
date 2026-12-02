// 测试辅助：构造最小 ZIP / OPC 容器（DOCX / XLSX / PPTX 样本）
// 只写 "stored" 与 "deflate" 两种方式，够覆盖解析器；不追求通用。
import { deflateRawSync } from "node:zlib";

function u16(value: number): Buffer {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value, 0);
  return buf;
}

function u32(value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value, 0);
  return buf;
}

/** entries：文件名 → 文本内容（UTF-8）；compress=true 用 deflateRaw */
export function makeZip(entries: Record<string, string>, options: { compress?: boolean } = {}): Uint8Array {
  const compress = options.compress ?? false;
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, "utf8");
    const raw = Buffer.from(content, "utf8");
    const data = compress ? deflateRawSync(raw) : raw;
    const method = compress ? 8 : 0;

    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20), // version
      u16(0), // flags
      u16(method),
      u16(0), // time
      u16(0), // date
      u32(0), // crc32（解析器不校验）
      u32(data.length),
      u32(raw.length),
      u16(nameBuf.length),
      u16(0),
      nameBuf,
      data,
    ]);
    localParts.push(local);

    const central = Buffer.concat([
      u32(0x02014b50),
      u16(20), // version made by
      u16(20), // version needed
      u16(0), // flags
      u16(method),
      u16(0),
      u16(0),
      u32(0),
      u32(data.length),
      u32(raw.length),
      u16(nameBuf.length),
      u16(0), // extra
      u16(0), // comment
      u16(0), // disk
      u16(0), // internal attrs
      u32(0), // external attrs
      u32(offset),
      nameBuf,
    ]);
    centralParts.push(central);
    offset += local.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(centralParts.length),
    u16(centralParts.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return new Uint8Array(Buffer.concat([...localParts, centralDir, eocd]));
}

export function makeDocx(paragraphs: Array<{ text: string; heading?: number }>): Uint8Array {
  const body = paragraphs
    .map(({ text, heading }) => {
      const style = heading ? `<w:pPr><w:pStyle w:val="Heading${heading}"/></w:pPr>` : "";
      return `<w:p>${style}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
    })
    .join("");
  return makeZip({
    "[Content_Types].xml": '<?xml version="1.0"?><Types/>',
    "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`,
  });
}

export function makeXlsx(rows: string[][], sheetName = "规则"): Uint8Array {
  const strings = [...new Set(rows.flat())];
  const sharedXml = strings.map((s) => `<si><t>${s}</t></si>`).join("");
  const cellXml = rows
    .map((row, r) => {
      const cells = row
        .map((value, c) => {
          const ref = `${String.fromCharCode(65 + c)}${r + 1}`;
          const index = strings.indexOf(value);
          return `<c r="${ref}" t="s"><v>${index}</v></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  return makeZip(
    {
      "[Content_Types].xml": '<?xml version="1.0"?><Types/>',
      "xl/workbook.xml": `<?xml version="1.0"?><workbook><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/sharedStrings.xml": `<?xml version="1.0"?><sst>${sharedXml}</sst>`,
      "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet><sheetData>${cellXml}</sheetData></worksheet>`,
    },
    { compress: true },
  );
}

export function makePptx(slides: string[][]): Uint8Array {
  const entries: Record<string, string> = { "[Content_Types].xml": '<?xml version="1.0"?><Types/>' };
  slides.forEach((texts, index) => {
    const runs = texts.map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join("");
    entries[`ppt/slides/slide${index + 1}.xml`] = `<?xml version="1.0"?><p:sld><p:txBody>${runs}</p:txBody></p:sld>`;
  });
  return makeZip(entries);
}

/** 最小 PDF：未压缩内容流里放 Tj 文本 */
export function makePdf(lines: string[], options: { encrypted?: boolean; scanned?: boolean } = {}): Uint8Array {
  const content = options.scanned
    ? "q 100 0 0 100 0 0 cm /Im0 Do Q"
    : `BT /F1 12 Tf 72 720 Td ${lines.map((line) => `(${line}) Tj 0 -16 Td`).join(" ")} ET`;
  const dict = options.encrypted ? "<< /Length 10 /Encrypt 5 0 R >>" : `<< /Length ${content.length} >>`;
  const body = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj",
    `4 0 obj ${dict} stream\n${content}\nendstream endobj`,
    "trailer << /Root 1 0 R >>",
    "%%EOF",
  ].join("\n");
  return new Uint8Array(Buffer.from(body, "utf8"));
}
