// 5.4 批准：节点入口。
//
// 业务实现在 proposals/approve.ts（批准是提案的通用动作，工作台也调它）。
// 这里保留节点身份与状态键，方便「第 5 步」按节点装配；不复制逻辑。
export const STATUS_KEY = "5.4" as const;

export { approveProposal, type ApproveResult } from "../../../proposals/approve.ts";
