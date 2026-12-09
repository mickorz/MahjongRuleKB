// 3.1 作答：第 3 步的回答按稳定键写进 <CHG>/intake-answers.json。
//
// 节点只做入口与状态键；读写实现放 shared/answers.ts（覆盖矩阵同步也要读同一份）。
export const STATUS_KEY = "3.1" as const;

export {
  answerKeyOf,
  readAnswers,
  writeAnswer,
  type IntakeAnswer,
  type IntakeAnswers,
} from "../../shared/answers.ts";
