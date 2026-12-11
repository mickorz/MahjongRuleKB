// 文本归一化：中文/字母/数字之外全部剥掉（标点、空白、转义、全半角差异都不影响比对）
//
// 为什么单独一个文件：coverage.ts 与 2.3 的「statement 定位原句行号」共用同一口径——
// 两处归一化规则漂移，定位就会失配。
export function normalizeText(text: string): string {
  return String(text ?? "")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1") // 先还原 markdown 转义（原文表格里 \|、\- 很常见）
    .replace(/\r\n/g, "\n")
    .replace(/[^A-Za-z0-9\u4e00-\u9fff]/g, "")
    .toLowerCase();
}
