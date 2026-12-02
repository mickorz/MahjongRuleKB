# @mahjong-kb/document-parser

把文件内容解析成统一的 `ParsedDocument`（正文 + 章节 + 表格 + 告警）。**纯函数，不读磁盘、不调 LLM**。

## 用法

```ts
import { parseDocument, findParser, supportedExtensions } from "@mahjong-kb/document-parser";

const doc = parseDocument({ fileName: "rules.md", text });
doc.metadata;        // { fileName, format, size, encoding }
doc.content.text;    // 原文
doc.content.sections;// [{ level, title, text }]
doc.content.tables;  // [{ headers, rows }]
doc.warnings;        // 例如「JSON 不合法：…」
```

## 支持格式与保真度

| 格式 | 扩展名 | `metadata.fidelity` | 边界 |
| --- | --- | --- | --- |
| Markdown / TXT / JSON / YAML / CSV | `.md` / `.txt` / `.json` / `.yaml` / `.csv` 等 | `structured` | 可提取章节或表格的结构化文本；仍不执行嵌入代码 |
| DOCX / PPTX | `.docx` / `.pptx` | `text-only` | 提取可见文本；样式、图片、图表、修订记录和嵌入对象可能丢失 |
| XLSX | `.xlsx` | `partial` | 提取常规单元格与表格；公式、合并单元格、图表、隐藏表与格式可能丢失 |
| PDF 文本层 | `.pdf` | `text-only` | 仅支持简单未加密文本层（未压缩 / FlateDecode） |
| 扫描版 PDF | `.pdf` | `partial` | 返回 OCR 提示，**不假装读取到完整内容** |

不支持的类型抛 `DocumentParseError('unsupported')`；超过文本 `maxChars`（默认 20 万字符）或二进制 `maxBytes`（默认 20MB）抛 `too_large`。

调用方必须把 `text-only` / `partial` 当作**非完整事实源**：不得根据未提取到的内容断言原文不存在；需要完整性时应读原文、使用成熟解析器或要求人工确认。

## 扩展

`PARSERS` 是解析器注册表；新格式实现 `Parser` 接口（`format` / `extensions` / `parse`）后加入即可。
