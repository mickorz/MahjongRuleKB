// ask_user_question 的工具参数描述（手写 JSON Schema，与 tools.ts 同风格）
// 上游用 typebox（thinkrail src/schema.ts），本仓库不引 typebox，改写为同形状的 JSON Schema。
import { ASK_MAX_HEADER_LENGTH, ASK_MAX_LABEL_LENGTH, ASK_MAX_OPTIONS, ASK_MAX_REASON_LENGTH, ASK_MIN_OPTIONS } from "./core.ts";

const optionSchema = {
  type: "object",
  properties: {
    label: { type: "string", description: `MAX ${ASK_MAX_LABEL_LENGTH} CHARACTERS。用户看到的简短标签（1-5 个词）` },
    description: { type: "string", description: "这个选项意味着什么、代价或后果" },
    preview: { type: "string", description: "可选的 markdown 预览（代码、ASCII 草图、配置），并排比较用；仅单选" },
    recommendedReason: {
      type: "string",
      description: `MAX ${ASK_MAX_REASON_LENGTH} CHARACTERS。为什么推荐这个选项，一句话；只加在带「(Recommended)」的那个选项上`,
    },
  },
  required: ["label", "description"],
  additionalProperties: false,
};

const questionSchema = {
  type: "object",
  properties: {
    question: { type: "string", description: "完整的问题，以问号结尾" },
    header: { type: "string", description: `MAX ${ASK_MAX_HEADER_LENGTH} CHARACTERS。问题旁的短标签，如「财神」` },
    options: {
      type: "array",
      minItems: ASK_MIN_OPTIONS,
      maxItems: ASK_MAX_OPTIONS,
      description:
        "1-4 个互斥选项。「Other」自由输入、Skip、Discuss this… 由界面自动添加，不要自己造这些标签（保留标签会被拒）",
      items: optionSchema,
    },
    multiSelect: { type: "boolean", description: "允许多选。Other 自由输入仍可用" },
  },
  required: ["question", "header", "options"],
  additionalProperties: false,
};

export const ASK_USER_QUESTION_PARAMETERS = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      minItems: 1,
      description: "一个或多个要问的问题",
      items: questionSchema,
    },
  },
  required: ["questions"],
  additionalProperties: false,
} as const;

export const ASK_USER_QUESTION_DESCRIPTION = `在无法继续时必须先问清楚，而不是猜。使用场景：
1. 请求不完整，缺少必须由人决定的关键信息；
2. 需要用户偏好、需求或方向选择。

调用本工具会暂停：问题以问卷形式展示，用户的答案作为本工具的结果返回。在等待期间不要继续被阻塞的工作，也不要假设答案。
- 每个问题自动带「Other」自由输入、「Discuss this…」先讨论该题、整卷 Skip —— 不要自己造这些选项（保留标签会被拒）。
- 多个答案同时有效时用 multiSelect: true。
- 推荐某个选项时：把它放第一个，标签末尾加「(Recommended)」，并填 recommendedReason 一句话说明理由。
- 一次调用 = 一轮：把所有现在能问的问题放进同一次调用，不要拆成连续多次调用。
- ask_user_question 必须是本轮唯一的工具调用；同轮出现其它工具调用会被整批拒绝。`;

export const ASK_USER_QUESTION_GUIDELINES: readonly string[] = [
  "请求含糊且必须由人决定时调用 ask_user_question：一次调用承载当前所有可答问题（依赖别的问题答案的留到下一轮），每题 1-4 个选项。",
  "每个选项都要有简短标签（1-5 个词）和说明其含义/代价的描述。",
  "推荐时把该选项放第一个、标签加「(Recommended)」、并填 recommendedReason；用户随时可以自定义回答或跳过。",
  "ask_user_question 必须是本轮唯一的工具调用；拿到答案后再继续其它工具。",
];
