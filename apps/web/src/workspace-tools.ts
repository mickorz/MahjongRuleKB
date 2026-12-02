// 工作区文件工具（apps/web 适配层：磁盘访问只在这里）
//
// 边界：
// - 所有路径都是工作区相对路径，权限与逃逸防护交给 workspace-core；
// - 默认只读全工作区，只允许写 workspace-files/output/**；
// - 不能写 rulebook/**（正式规则改动仍走 Proposal → Approval → Transaction）；
// - 不提供 Shell、网络、删除与二进制写入。
import { isBinaryFile, parseDocument } from "../../../packages/document-parser/src/index.ts";
import type { ToolSpec } from "../../../packages/studio-runtime/src/assistant/tools.ts";
import type { QueryErrorCode, ToolResult } from "../../../packages/studio-runtime/src/query/types.ts";
import { createPolicy } from "../../../packages/workspace-core/src/index.ts";
import { openWorkspace, WorkspaceError } from "../../../packages/workspace-core/src/node.ts";

/** 读：全工作区；写：只到产出目录 */
export const WORKSPACE_WRITE_ROOT = "workspace-files/output";

const TEXT_EXTENSIONS = [".md", ".markdown", ".txt", ".json", ".yaml", ".yml", ".csv", ".log"] as const;
/** 文档解析支持的扩展名：文本类 + 二进制容器 */
const DOCUMENT_EXTENSIONS = [...TEXT_EXTENSIONS, ".pdf", ".docx", ".xlsx", ".pptx"] as const;
const MAX_READ_BYTES = 200 * 1024;
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_WRITE_CHARS = 200 * 1024;

const fail = (code: QueryErrorCode, message: string, hint?: string): ToolResult<never> => ({
  ok: false,
  error: { code, message, ...(hint ? { hint } : {}) },
});

/** WorkspaceError → ToolResult：路径/权限问题一律 invalid_params，其余按读失败处理 */
function mapError(error: unknown): ToolResult<never> {
  if (error instanceof WorkspaceError) {
    const code: QueryErrorCode =
      error.code === "not_found" || error.code === "not_a_file" || error.code === "not_a_directory"
        ? "not_found"
        : error.code === "too_large" || error.code === "unsupported"
          ? "invalid_params"
          : "invalid_params";
    return fail(code, error.message, error.code === "denied" ? "只能写 workspace-files/output/ 下的文件" : undefined);
  }
  return fail("io_error", (error as Error).message);
}

const obj = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const str = (description: string): Record<string, unknown> => ({ type: "string", description });
const bool = (description: string): Record<string, unknown> => ({ type: "boolean", description });
const num = (description: string): Record<string, unknown> => ({ type: "number", description });

function arg(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new WorkspaceError("bad_path", "参数必须是对象");
  return input as Record<string, unknown>;
}

function requiredString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) throw new WorkspaceError("bad_path", `缺少参数 ${key}`);
  return value;
}

export function createWorkspaceTools(kbRoot: string): ToolSpec[] {
  const open = () =>
    openWorkspace({
      root: kbRoot,
      policy: createPolicy({ read: ["**"], write: [`${WORKSPACE_WRITE_ROOT}/**`] }),
      maxReadBytes: MAX_READ_BYTES,
    });

  const tools: ToolSpec[] = [
    {
      name: "list_workspace_files",
      description:
        "列出工作区目录里的文件与子目录。默认列工作区根、只看一层；深度最多 3 层。返回相对路径与大小。",
      parameters: obj({ dir: str("工作区相对目录，默认根目录"), depth: num("递归深度，默认 1，最多 3"), limit: num("最多返回条数，默认 100") }, []),
      maxCallsPerTool: 3,
      run: (input) => {
        try {
          const args = arg(input);
          const dir = typeof args.dir === "string" ? args.dir : ".";
          const depth = Math.min(typeof args.depth === "number" ? args.depth : 1, 3);
          const limit = Math.min(typeof args.limit === "number" ? args.limit : 100, 200);
          const entries = open().listFiles({ dir, depth, limit });
          return { ok: true, data: { dir, entries, truncated: entries.length >= limit }, citations: [] };
        } catch (error) {
          return mapError(error);
        }
      },
    },
    {
      name: "read_workspace_file",
      description:
        "读取工作区里的文本文件（md/txt/json/yaml/csv/log），默认上限 200KB。Office/PDF 先不入内，交给 read_workspace_document。",
      parameters: obj({ path: str("工作区相对文件路径") }, ["path"]),
      maxCallsPerTool: 6,
      run: (input) => {
        try {
          const path = requiredString(arg(input), "path");
          const text = open().readFile(path, { extensions: TEXT_EXTENSIONS, maxBytes: MAX_READ_BYTES });
          return { ok: true, data: { path, chars: text.length, text }, citations: [] };
        } catch (error) {
          return mapError(error);
        }
      },
    },
    {
      name: "read_workspace_document",
      description:
        "按类型解析工作区的文档（markdown/txt/json/yaml/csv/pdf/docx/xlsx/pptx），返回正文、章节、表格与告警。扫描版 PDF 会明确提示需要 OCR，解析失败会报错而不是返回空内容。",
      parameters: obj({ path: str("工作区相对文件路径") }, ["path"]),
      maxCallsPerTool: 4,
      run: (input) => {
        try {
          const path = requiredString(arg(input), "path");
          const workspace = open();
          const document = isBinaryFile(path)
            ? parseDocument({
                fileName: path,
                bytes: workspace.readBytes(path, { extensions: DOCUMENT_EXTENSIONS, maxBytes: MAX_DOCUMENT_BYTES }),
              })
            : parseDocument({
                fileName: path,
                text: workspace.readFile(path, { extensions: DOCUMENT_EXTENSIONS, maxBytes: MAX_READ_BYTES }),
              });
          // 模型不能把 text-only / partial 当完整事实源；后续应读原文或让用户确认。
          if (document.metadata.fidelity !== "structured") {
            document.warnings.push(`解析保真度为 ${document.metadata.fidelity}：可能遗漏样式、图表、公式或未提取文本，不得据此断言原文不存在。`);
          }
          return { ok: true, data: document, citations: [] };
        } catch (error) {
          return mapError(error);
        }
      },
    },
    {
      name: "search_workspace_files",
      description: "按文件名或正文关键词搜索工作区文件（默认最多 4 层深、返回 20 条）。只搜文本类文件。",
      parameters: obj({ query: str("关键词"), dir: str("限定目录，默认根目录"), limit: num("最多返回条数，默认 20") }, ["query"]),
      maxCallsPerTool: 3,
      run: (input) => {
        try {
          const args = arg(input);
          const query = requiredString(args, "query");
          const dir = typeof args.dir === "string" ? args.dir : ".";
          const limit = Math.min(typeof args.limit === "number" ? args.limit : 20, 50);
          const entries = open().searchFiles(query, { dir, extensions: TEXT_EXTENSIONS, limit });
          return { ok: true, data: { query, entries }, citations: [] };
        } catch (error) {
          return mapError(error);
        }
      },
    },
    {
      name: "write_workspace_file",
      description:
        `把生成结果写到工作区产出目录（只允许 ${WORKSPACE_WRITE_ROOT}/ 下）。默认不覆盖已有文件；确需覆盖要显式 overwrite=true。`,
      parameters: obj(
        {
          path: str(`相对路径，必须以 ${WORKSPACE_WRITE_ROOT}/ 开头`),
          content: str("完整文件内容"),
          overwrite: bool("是否允许覆盖已有文件，默认 false"),
        },
        ["path", "content"],
      ),
      maxCallsPerTool: 4,
      run: (input) => {
        try {
          const args = arg(input);
          const path = requiredString(args, "path");
          if (typeof args.content !== "string") throw new WorkspaceError("bad_path", "缺少参数 content");
          if (args.content.length > MAX_WRITE_CHARS) {
            return fail("invalid_params", `内容超过 ${MAX_WRITE_CHARS} 字符，请拆分后分次写入`);
          }
          const written = open().writeFile(path, args.content, { overwrite: args.overwrite === true });
          return { ok: true, data: written, citations: [] };
        } catch (error) {
          return mapError(error);
        }
      },
    },
    {
      name: "verify_workspace_artifact",
      description: "重新读取刚生成的文件，确认存在、大小与开头内容，用于交付前自检。",
      parameters: obj({ path: str("工作区相对文件路径") }, ["path"]),
      maxCallsPerTool: 3,
      run: (input) => {
        try {
          const path = requiredString(arg(input), "path");
          const workspace = open();
          const info = workspace.verifyFile(path);
          const head = workspace.readFile(path, { maxBytes: 4096 }).slice(0, 400);
          return { ok: true, data: { ...info, head }, citations: [] };
        } catch (error) {
          return mapError(error);
        }
      },
    },
  ];

  return tools;
}
