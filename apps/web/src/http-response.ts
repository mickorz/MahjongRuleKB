// 统一的 HTTP 响应助手：JSON 与纯文本都带 no-store（本地工具，改完立刻看到）
import type { ServerResponse } from "node:http";

export const NO_STORE = { "cache-control": "no-store, must-revalidate" } as const;

export const json = (res: ServerResponse, status: number, payload: unknown): void => {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...NO_STORE,
  });
  res.end(body);
};

export const text = (res: ServerResponse, status: number, body: string, contentType = "text/plain; charset=utf-8"): void => {
  res.writeHead(status, {
    "content-type": contentType,
    "content-length": Buffer.byteLength(body),
    ...NO_STORE,
  });
  res.end(body);
};
