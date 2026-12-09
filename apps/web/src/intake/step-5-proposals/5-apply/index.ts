// 5.5 应用：节点入口。
//
// 业务实现在 proposals/apply.ts（应用是提案的通用动作）。
// 这里保留节点身份与状态键；不复制逻辑。
export const STATUS_KEY = "5.5" as const;

export { applyProposal, type ApplyResult } from "../../../proposals/apply.ts";
