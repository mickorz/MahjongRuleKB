// 并发测试用的子进程 worker：真进程（spawn），不是 Promise 模拟
//
// 用法：
//   node tests/server/fixtures/proposal-worker.ts apply  <kbRoot> <proposalId> [waitFile]
//   node tests/server/fixtures/proposal-worker.ts body   <kbRoot> <proposalId> <text> [waitFile]
//
// 输出：一行 JSON（结果对象）。退出码 0 表示命令执行完（业务失败也算 0，看 JSON 的 ok）。
// waitFile：父进程 touch 后各 worker 一起起跑，避免「其实串行」的假并发。
import { existsSync } from "node:fs";

import { applyProposal } from "../../../apps/web/src/proposals/apply.ts";
import { updateProposalBody } from "../../../apps/web/src/proposals/edit-body.ts";

const sleep = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

/** 等到父进程创建 waitFile（最多 10s）—— 同步忙等，保持 worker 逻辑简单 */
function waitFor(file: string | undefined): void {
  if (!file) return;
  const deadline = Date.now() + 10_000;
  while (!existsSync(file) && Date.now() < deadline) sleep(5);
}

async function main(): Promise<void> {
  const [cmd, kbRoot, id, arg3, arg4] = process.argv.slice(2);
  if (!cmd || !kbRoot || !id) {
    console.log(JSON.stringify({ ok: false, error: "usage: <apply|body> <kbRoot> <id> [text] [waitFile]" }));
    return;
  }
  if (cmd === "apply") {
    waitFor(arg3 ?? arg4);
    console.log(JSON.stringify(await applyProposal(kbRoot, id)));
    return;
  }
  if (cmd === "body") {
    waitFor(arg4);
    console.log(JSON.stringify(await updateProposalBody(kbRoot, id, arg3 ?? "")));
    return;
  }
  console.log(JSON.stringify({ ok: false, error: `unknown command: ${cmd}` }));
}

await main();
