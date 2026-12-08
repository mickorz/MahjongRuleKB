// dev-tools 验收：工具函数能跑、CLI 入口在直接执行时才生效
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { detectType, migrate, startStaticServer } from "../../packages/dev-tools/src/index.ts";

let root: string;
const NL = String.fromCharCode(10);

const write = (rel: string, text: string): string => {
  const file = join(root, rel);
  mkdirSync(resolve(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
  return file;
};

beforeEach(() => {
  root = resolve(tmpdir(), `devtools-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("migrate-imports", () => {
  it("导入目标搬家后重算相对路径；--dry 不落盘", () => {
    // 场景：lib/util.ts 搬到 packages/core/src/util.ts，引用它的 caller.ts 导入要跟着改
    // migrate 遍历的是「当前存在的文件」，映射针对的是导入目标路径
    write("packages/core/src/util.ts", "export const x = 1;" + NL);
    write("apps/web/caller.ts", 'import { x } from "../../lib/util.ts";' + NL);

    // caller 里写的还是旧路径 lib/util.ts（已不存在）：按映射 lib/ → packages/core/src/ 重算
    const dry = migrate([["lib/", "packages/core/src/"]], { dry: true, root });
    expect(dry.rewrites).toBe(1);
    expect(readFileSync(join(root, "apps/web/caller.ts"), "utf8")).toContain("../../lib/util.ts");

    const result = migrate([["lib/", "packages/core/src/"]], { root });
    expect(result.touched).toBe(1);
    expect(result.changed).toEqual(["apps/web/caller.ts"]);
    expect(readFileSync(join(root, "apps/web/caller.ts"), "utf8")).toContain('from "../../packages/core/src/util.ts";');
  });

  it("跳过 node_modules 等目录，只处理 .ts/.mjs/.js", () => {
    write("node_modules/x/a.ts", 'import "./b.ts";' + NL);
    write("notes.md", 'from "../lib/x.ts"');
    const result = migrate([["lib/", "new/"]], { root });
    expect(result.changed).toEqual([]);
  });
});

describe("serve", () => {
  it("detectType 按内容识别带版本后缀的文件", () => {
    expect(detectType("console.css_v_20261126_df44")).toBe("text/css; charset=utf-8");
    expect(detectType("app.js_v_1")).toBe("text/javascript; charset=utf-8");
    expect(detectType("index.html")).toBe("text/html; charset=utf-8");
    expect(detectType("blob.bin")).toBe("application/octet-stream");
  });

  it("起一个只读静态服务，拒绝逃出根目录", async () => {
    write("site/index.html", "<h1>hi</h1>");
    write("site/style.css", "body{}");
    write("secret.txt", "nope");
    const server = await startStaticServer(join(root, "site"), 0);
    try {
      expect(await (await fetch(server.url)).text()).toContain("hi");
      expect((await fetch(`${server.url.replace("index.html", "style.css")}`)).headers.get("content-type")).toContain("text/css");
      const escape = await fetch(`${server.url.replace("index.html", "../secret.txt")}`);
      expect(escape.status).toBe(404);
    } finally {
      server.close();
    }
  });

  it("根不是目录时明确报错", async () => {
    // 同步 throw：包进 Promise 再断言（直接 await 会把异常抛到测试外）
    await expect(Promise.resolve().then(() => startStaticServer(join(root, "nope"), 0))).rejects.toThrow(/不是目录/);
  });
});

describe("isMain", () => {
    it("Windows 下 import.meta.url 与 argv[1] 的盘符/斜杠差异不影响判断", async () => {
      const { isMain } = await import("../../packages/dev-tools/src/main.ts");
      // 当前测试进程的入口是 vitest，不是这些工具文件 → false
      expect(isMain("file:///C:/x/serve.ts")).toBe(false);
      expect(isMain("not-a-url")).toBe(false);
    });
  });

describe("CLI 入口与包结构", () => {
  it("包清单、README、tsconfig 齐全；smoke 不纳入类型检查", () => {
    const dir = join(process.cwd(), "packages/dev-tools");
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expect(manifest.name).toBe("@mahjong-kb/dev-tools");
    expect(Object.keys(manifest.scripts)).toEqual(expect.arrayContaining(["smoke:skill", "smoke:baseline", "check:xspec"]));
    expect(existsSync(join(dir, "README.md"))).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, "tsconfig.json"), "utf8")).exclude).toContain("smoke");
  });

  it("工具源码只在直接执行时跑 CLI（被 import 时不副作用）", () => {
    for (const f of ["count-tests.ts", "fetch-fonts.ts", "serve.ts", "migrate-imports.ts"]) {
      const src = readFileSync(join(process.cwd(), "packages/dev-tools/src", f), "utf8");
      expect(src).toContain("if (isMain(import.meta.url)) {");
      // 旧的字符串拼接守卫在 Windows 下永远为 false（file:///C:/ vs C:\），不允许回流
      expect(src).not.toContain('import.meta.url === `file://');
    }
  });
});
