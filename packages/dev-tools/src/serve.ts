// 极简静态服务器（仅本机 127.0.0.1）：预览任意目录下的 HTML/截图/样式稿
// 用法（仓库根）：node packages/dev-tools/src/serve.ts <目录> [端口] [入口文件]
// 例：node packages/dev-tools/src/serve.ts ./tmp/mock 4180 index.html
// 边界：只读；拒绝路径逃出根目录；文件名带版本后缀时按内容猜 MIME。
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { isMain } from "./main.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

/** 抓取的文件名常带版本后缀（xxx.css_v_20261126_df44），extname 认不出，按内容猜 */
export function detectType(file: string): string {
  if (/\.css(\.|_|$)/.test(file)) return "text/css; charset=utf-8";
  if (/\.(m?js)(\.|_|$)/.test(file)) return "text/javascript; charset=utf-8";
  return TYPES[extname(file)] ?? "application/octet-stream";
}

export function startStaticServer(root: string, port: number, entry = "index.html"): Promise<{ url: string; close: () => void }> {
  const base = resolve(root);
  if (!existsSync(base) || !statSync(base).isDirectory()) throw new Error(`不是目录：${base}`);

  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    const rel = normalize(url === "/" ? `/${entry}` : url).replace(/^[/\\]+/, "");
    const file = join(base, rel);
    if (!file.startsWith(base) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": detectType(file), "cache-control": "no-store" });
    res.end(readFileSync(file));
  });

  return new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const actual = (server.address() as { port: number }).port;
      resolvePromise({
        url: `http://127.0.0.1:${actual}/${entry}`,
        close: () => server.close(),
      });
    });
  });
}

if (isMain(import.meta.url)) {
  const root = process.argv[2];
  const port = Number(process.argv[3] ?? 4180);
  const entry = process.argv[4] ?? "index.html";
  if (!root) {
    console.error("用法：node packages/dev-tools/src/serve.ts <目录> [端口] [入口文件]");
    process.exit(1);
  }
  startStaticServer(root, port, entry)
    .then(({ url }) => console.log(`静态预览：${url}`))
    .catch((error) => {
      console.error(`[serve] ${error.message}`);
      process.exit(1);
    });
}
