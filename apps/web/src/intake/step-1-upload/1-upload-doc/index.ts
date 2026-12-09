// 1.1 上传原文：只落到 _inbox，不绑定玩法（确认基线是 1.4 的事）。
//
// 判据提醒：1.4 会把文件移出 _inbox，所以「我上传过」不能用 _inbox 非空判断，
// 要看任务记的 sourcePath（见 status/projection.ts 的 d11）。
export const STATUS_KEY = "1.1" as const;

export {
  INBOX_DIR,
  listInbox,
  readInboxDoc,
  removeInboxDoc,
  safeDocName,
  saveInboxDoc,
  type InboxFile,
} from "../../shared/inbox.ts";
