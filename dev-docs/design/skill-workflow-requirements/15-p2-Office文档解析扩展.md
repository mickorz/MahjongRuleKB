# P2-15 Office 文档解析扩展


## 状态（2026-12-02）：完成

- 实现：`packages/document-parser/src/zip.ts`（最小 OPC 读取）+ `parsers/office.ts`（DOCX/XLSX/PPTX）+ `parsers/pdf.ts`
- 测试：`tests/packages/document-parser-office.test.ts`（11 条，真实样本 + 损坏/加密/扫描件）
- 扫描版 PDF 只给 OCR 提示，不假装解析成功；`read_workspace_document` 已接入 bytes 通道

## 目标

在 P0 统一解析契约稳定后，逐项扩展 PDF、DOCX、XLSX 与 PPTX 的受控解析能力。

## 需求

- 以独立解析器接入 PDF、DOCX、XLSX、PPTX，复用 P0 的文件授权、大小限制、错误模型和 `ParsedDocument` 输出。
- 保留文档结构、表格、页码或工作表等来源定位信息；扫描版 PDF 必须明确标记为需要 OCR，不能假装完整解析。
- 针对恶意文件、加密文件、损坏文件、大文件和编码异常提供明确失败结果与资源限制。

## 验收

- 每种格式均有真实样本和失败样本测试。
- Agent 工具读取后能获得统一文档结构并追溯来源。

## 不包含

- OCR、图像理解和任意二进制执行不在本阶段。
