// dev-tools 公开入口：纯函数部分（供脚本 import 或测试）
export { isMain } from "./main.ts";
export { countTests, formatTestCounts, type TestCountRow } from "./count-tests.ts";
export { fetchFonts, FONT_DIR } from "./fetch-fonts.ts";
export { detectType, startStaticServer } from "./serve.ts";
export { migrate, type MigrateResult } from "./migrate-imports.ts";
