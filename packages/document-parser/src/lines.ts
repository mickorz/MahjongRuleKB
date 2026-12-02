// 行切分小工具：统一换行符、去掉行尾空白（各解析器共用，避免循环依赖）
export function lines(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""));
}
