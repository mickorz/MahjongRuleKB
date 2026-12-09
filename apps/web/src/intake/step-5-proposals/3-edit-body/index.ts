// 5.3 补槽位：节点入口。
//
// 业务实现在 proposals/edit-body.ts（正文编辑是提案的通用动作）。
// 这里保留节点身份与状态键；不复制逻辑。
export const STATUS_KEY = "5.3" as const;

export { readProposalBody, updateProposalBody } from "../../../proposals/edit-body.ts";
