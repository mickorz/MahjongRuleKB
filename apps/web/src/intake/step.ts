// step.ts：小步骤工厂
//
// 三件套只写一次：key 固定、derive 纯函数、run 有副作用经 io.status 写。
// 只读节点（4.1 / 5.1）没有 run；批量（3.2）复用 3.1 的键。
import type { StepContext } from "./status/projection.ts";
import type { SubStepKey, SubStatus } from "./status/schema.ts";

export interface SubStepIo {
  /** 写状态（唯一入口）；键已由 defineSubStep 固定 */
  setSub: (patch: Record<string, unknown>) => Promise<unknown>;
}

export type Derive = (ctx: StepContext) => { status: SubStatus; progress?: Record<string, number>; partial?: boolean } | undefined;

export interface ActionSubStep<K extends SubStepKey, I = unknown, R = unknown> {
  kind: "action";
  key: K;
  derive?: Derive;
  run: (input: I, io: SubStepIo) => Promise<R> | R;
}

export interface ViewSubStep {
  kind: "view";
  key: null;
}

export type SubStep<K extends SubStepKey = SubStepKey, I = unknown, R = unknown> = ActionSubStep<K, I, R> | ViewSubStep;

export function defineSubStep<K extends SubStepKey, I, R>(spec: ActionSubStep<K, I, R>): ActionSubStep<K, I, R> {
  if (!/^[1-5]\.[1-5]$/.test(spec.key)) throw new Error(`非法 STATUS_KEY：${spec.key}`);
  return spec;
}

export function defineView(): ViewSubStep {
  return { kind: "view", key: null };
}
