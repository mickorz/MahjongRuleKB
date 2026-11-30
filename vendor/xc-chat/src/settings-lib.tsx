// 设置面板：服务商与模型（provider × model 直配）
// 交互参考 thirdparties/xc-ui-flow 的 models-settings/custom-provider-dialog（Apache-2.0，REF-010），
// 代码为本仓库自写：只保留文本模型列表/表单/启停，无 image/video/3d/audio 与 OAuth 分支。
// 数据面：宿主同源 API（GET/POST /api/providers），apiKey 永不回显完整值（留空 = 保持原值）。
import * as React from "react";
import { createRoot } from "react-dom/client";
import "./settings-subset.css";

/** GET /api/providers 返回的单条 provider（apiKey 已脱敏，只作展示） */
export interface ProviderView {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyMasked: string;
  models: string[];
  enabled: boolean;
}

export interface ProvidersData {
  version: number;
  default?: string;
  providers: ProviderView[];
}

/** 编辑表单的本地状态（apiKey 留空 = 保持原值） */
interface FormState {
  /** 已有 provider 的 id；新增为空 */
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  modelsText: string;
  enabled: boolean;
}

const emptyForm = (): FormState => ({
  id: "",
  name: "",
  baseUrl: "",
  apiKey: "",
  modelsText: "",
  enabled: true,
});

/** 新增服务商的预填默认值（团队常用：边锋网络中转端点） */
const defaultForm = (): FormState => ({
  id: "bianfeng",
  name: "边锋网络",
  baseUrl: "https://aimeter.xk-devops.com/v1",
  apiKey: "",
  modelsText: "deepseek-v4.1-flash-official\nbf-flash\nBF_ULTRA",
  enabled: true,
});

/** 写接口统一带 CSRF 头（工作台写入约定） */
async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-rule-studio": "1" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data };
}

/** 每行一个 model id 的文本 → 数组（去空行去重） */
const parseModels = (text: string): string[] => {
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const id = line.trim();
    if (id) seen.add(id);
  }
  return [...seen];
};

function PlusIcon() {
  return React.createElement("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" },
    React.createElement("path", { d: "M12 5v14M5 12h14" }));
}

function TrashIcon() {
  return React.createElement("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" },
    React.createElement("path", { d: "M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" }));
}

function SettingsApp() {
  const [data, setData] = React.useState<ProvidersData | null>(null);
  const [form, setForm] = React.useState<FormState | null>(null);
  const [toast, setToast] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [testResult, setTestResult] = React.useState("");
  const toastTimer = React.useRef<number | undefined>(undefined);

  const showToast = (text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  };

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/providers");
      setData((await res.json()) as ProvidersData);
    } catch (e) {
      showToast("加载配置失败：" + (e as Error).message);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  /** 新增（带团队默认值）或编辑入口 */
  const startEdit = (p?: ProviderView) => {
    setTestResult("");
    setForm(p
      ? { id: p.id, name: p.name, baseUrl: p.baseUrl, apiKey: "", modelsText: p.models.join("\n"), enabled: p.enabled }
      : emptyForm());
  };

  /** 新增服务商：预填默认值（与 onboarding 弹窗一致） */
  const startNew = () => {
    setTestResult("");
    setForm(defaultForm());
  };

  /** 保存：整文件语义；apiKey 留空表示沿用原值（服务端 merge）；
   *  GET 视图里的 apiKeyMasked 是展示字段，必须剥掉（schema strict 不收未知字段） */
  const cleanProvider = (p: ProviderView, apiKeyOverride?: string) => ({
    id: p.id,
    name: p.name,
    baseUrl: p.baseUrl,
    apiKey: apiKeyOverride ?? "",
    models: p.models,
    enabled: p.enabled,
  });

  const save = async () => {
    if (!form || !data) return;
    const models = parseModels(form.modelsText);
    if (!form.id.trim()) return showToast("请填写 provider ID");
    if (!form.name.trim()) return showToast("请填写名称");
    if (!form.baseUrl.trim()) return showToast("请填写 Base URL");
    if (models.length === 0) return showToast("至少填写一个模型 ID");
    const rest = data.providers.filter((p) => p.id !== form.id).map((p) => cleanProvider(p));
    const payload = {
      version: 1,
      ...(data.default ? { default: data.default } : {}),
      providers: [
        ...rest,
        { id: form.id.trim(), name: form.name.trim(), baseUrl: form.baseUrl.trim(), apiKey: form.apiKey, models, enabled: form.enabled },
      ],
    };
    setBusy(true);
    const r = await postJson("/api/providers", payload);
    setBusy(false);
    if (!r.ok) return showToast("保存失败：" + String(r.data.message ?? r.data.error ?? r.status));
    setForm(null);
    showToast("已保存");
    void load();
  };

  /** 删除 provider（连带清理指向它的 default） */
  const remove = async (id: string) => {
    if (!data) return;
    if (!window.confirm(`删除服务商「${id}」？其模型将不可再选择。`)) return;
    const rest = data.providers.filter((p) => p.id !== id).map((p) => cleanProvider(p));
    const removed = data.providers.find((p) => p.id === id);
    const defaultGone = data.default && removed?.models.some((m) => `${id}/${m}` === data.default);
    setBusy(true);
    const r = await postJson("/api/providers", {
      version: 1,
      ...(defaultGone || !data.default ? {} : { default: data.default }),
      providers: rest,
    });
    setBusy(false);
    if (!r.ok) return showToast("删除失败：" + String(r.data.message ?? r.data.error ?? r.status));
    showToast("已删除");
    void load();
  };

  /** 测试连接：用表单里的 baseUrl + key（留空沿用已存值）发一条最小请求 */
  const test = async () => {
    if (!form) return;
    setTestResult("测试中…");
    const r = await postJson("/api/providers/test", {
      baseUrl: form.baseUrl.trim(),
      ...(form.apiKey ? { apiKey: form.apiKey } : {}),
      ...(form.id ? { providerId: form.id } : {}),
      model: parseModels(form.modelsText)[0],
    });
    if (r.ok) {
      const models = Array.isArray(r.data.models) ? (r.data.models as string[]) : [];
      setTestResult(`连接成功${models.length > 0 ? `，服务端报告 ${models.length} 个模型` : ""}`);
    } else {
      setTestResult("连接失败：" + String(r.data.message ?? r.data.error ?? r.status));
    }
  };

  /** 拉取模型清单：成功后填进表单（可再手改） */
  const discover = async () => {
    if (!form) return;
    setTestResult("拉取中…");
    const r = await postJson("/api/providers/test", {
      baseUrl: form.baseUrl.trim(),
      ...(form.apiKey ? { apiKey: form.apiKey } : {}),
      ...(form.id ? { providerId: form.id } : {}),
    });
    if (r.ok && Array.isArray(r.data.models) && (r.data.models as string[]).length > 0) {
      const models = r.data.models as string[];
      setForm({ ...form, modelsText: models.join("\n") });
      setTestResult(`已填入 ${models.length} 个模型，可再手动增删`);
    } else {
      setTestResult("拉取失败：" + String(r.data.message ?? "服务端未返回模型清单") + "，请手动填写");
    }
  };

  /** 切换全局默认模型 */
  const setDefault = async (key: string) => {
    if (!data) return;
    setBusy(true);
    const r = await postJson("/api/providers", {
      version: 1,
      ...(key ? { default: key } : {}),
      providers: data.providers.map((p) => cleanProvider(p)),
    });
    setBusy(false);
    if (!r.ok) return showToast("设置默认失败：" + String(r.data.message ?? r.status));
    showToast("默认模型已更新");
    void load();
  };

  const toggleEnabled = async (p: ProviderView) => {
    if (!data) return;
    setBusy(true);
    const r = await postJson("/api/providers", {
      version: 1,
      ...(data.default ? { default: data.default } : {}),
      providers: data.providers.map((x) => (x.id === p.id ? { ...cleanProvider(x), enabled: !x.enabled } : cleanProvider(x))),
    });
    setBusy(false);
    if (!r.ok) return showToast("操作失败：" + String(r.data.message ?? r.status));
    void load();
  };

  /** 全部 enabled provider × model（默认模型下拉用） */
  const defaultOptions: Array<{ key: string; label: string }> = (data?.providers ?? [])
    .filter((p) => p.enabled)
    .flatMap((p) => p.models.map((m) => ({ key: `${p.id}/${m}`, label: `${p.name} · ${m}` })));

  return React.createElement(
    "div",
    { className: "settings-host" },
    React.createElement(
      "div",
      { className: "settings-head" },
      React.createElement("h1", null, "服务商与模型"),
      React.createElement("button", { className: "s-btn s-btn-gold", onClick: startNew, disabled: busy },
        React.createElement(PlusIcon), "新增服务商"),
    ),
    React.createElement("p", { className: "settings-hint" },
      "聊天框与生成管道共用这份配置；apiKey 保存后不再显示，编辑时留空表示保持不变。"),
    data && data.providers.length === 0
      ? React.createElement("div", { className: "settings-empty" }, "还没有配置任何服务商。点右上角「新增服务商」，填好 Base URL 与 API Key 后即可在聊天框使用。")
      : null,
    React.createElement(
      "div",
      { className: "provider-list" },
      (data?.providers ?? []).map((p) =>
        React.createElement(
          "div",
          { className: "provider-row" + (p.enabled ? "" : " provider-row--off"), key: p.id },
          React.createElement(
            "div",
            { className: "provider-main" },
            React.createElement(
              "div",
              { className: "provider-title" },
              React.createElement("span", { className: "provider-name" }, p.name),
              React.createElement("span", { className: "provider-id" }, p.id),
              p.enabled ? null : React.createElement("span", { className: "provider-badge" }, "已停用"),
            ),
            React.createElement("div", { className: "provider-meta" }, p.baseUrl),
            React.createElement(
              "div",
              { className: "provider-meta" },
              `${p.models.length} 个模型：${p.models.join("、")}`,
              p.apiKeyMasked ? `｜Key ${p.apiKeyMasked}` : "",
            ),
          ),
          React.createElement(
            "div",
            { className: "provider-actions" },
            React.createElement("label", { className: "s-switch", title: p.enabled ? "点击停用" : "点击启用" },
              React.createElement("input", { type: "checkbox", checked: p.enabled, onChange: () => void toggleEnabled(p) }),
              React.createElement("span", null)),
            React.createElement("button", { className: "s-btn", onClick: () => startEdit(p) }, "编辑"),
            React.createElement("button", { className: "s-btn s-btn-danger", onClick: () => void remove(p.id) },
              React.createElement(TrashIcon), "删除"),
          ),
        ),
      ),
    ),
    defaultOptions.length > 0
      ? React.createElement(
          "div",
          { className: "default-row" },
          React.createElement("span", { className: "default-label" }, "默认模型"),
          React.createElement(
            "select",
            { value: data?.default ?? "", onChange: (e) => void setDefault(e.target.value) },
            React.createElement("option", { value: "" }, "（自动：第一个启用的模型）"),
            defaultOptions.map((o) => React.createElement("option", { key: o.key, value: o.key }, o.label)),
          ),
        )
      : null,
    form
      ? React.createElement(
          "form",
          { className: "provider-form", onSubmit: (e: React.FormEvent) => { e.preventDefault(); void save(); } },
          React.createElement("h2", null, form.id ? `编辑服务商：${form.id}` : "新增服务商"),
          React.createElement(
            "div",
            { className: "form-grid" },
            React.createElement("label", null, "ID（唯一，英文）"),
            React.createElement("input", { value: form.id, placeholder: "zhipu", disabled: !!form.id, onChange: (e) => setForm({ ...form, id: e.target.value }) }),
            React.createElement("label", null, "名称"),
            React.createElement("input", { value: form.name, placeholder: "智谱", onChange: (e) => setForm({ ...form, name: e.target.value }) }),
            React.createElement("label", null, "Base URL"),
            React.createElement("input", { value: form.baseUrl, placeholder: "https://open.bigmodel.cn/api/paas/v4", onChange: (e) => setForm({ ...form, baseUrl: e.target.value }) }),
            React.createElement("label", null, "API Key"),
            React.createElement("input", { type: "password", value: form.apiKey, placeholder: form.id ? "留空保持不变" : "sk-…", onChange: (e) => setForm({ ...form, apiKey: e.target.value }) }),
            React.createElement("label", null, "模型清单（一行一个）"),
            React.createElement("textarea", { value: form.modelsText, rows: 5, placeholder: "glm-4.7\nglm-4.7-flash", onChange: (e) => setForm({ ...form, modelsText: e.target.value }) }),
            React.createElement("label", null, "启用"),
            React.createElement("input", { type: "checkbox", checked: form.enabled, onChange: (e) => setForm({ ...form, enabled: e.target.checked }) }),
          ),
          testResult ? React.createElement("div", { className: "test-result" }, testResult) : null,
          React.createElement(
            "div",
            { className: "form-actions" },
            React.createElement("button", { type: "button", className: "s-btn", onClick: () => void discover(), disabled: busy }, "拉取模型列表"),
            React.createElement("button", { type: "button", className: "s-btn", onClick: () => void test(), disabled: busy }, "测试连接"),
            React.createElement("span", { className: "form-spacer" }),
            React.createElement("button", { type: "button", className: "s-btn", onClick: () => setForm(null), disabled: busy }, "取消"),
            React.createElement("button", { type: "submit", className: "s-btn s-btn-gold", disabled: busy }, "保存"),
          ),
        )
      : null,
    toast ? React.createElement("div", { className: "s-toast" }, toast) : null,
  );
}

/** 每个宿主元素只允许一个 React root */
const mounted = new WeakMap<HTMLElement, { root: ReturnType<typeof createRoot>; shadowRoot: ShadowRoot }>();

/** 挂载设置面板（Shadow DOM 隔离，与 chat-lib 同一模式） */
export function mountSettings(el: HTMLElement, options: { cssUrl?: string } = {}): { shadowRoot: ShadowRoot } {
  const existing = mounted.get(el);
  if (existing) return { shadowRoot: existing.shadowRoot };
  const shadow = el.shadowRoot ?? el.attachShadow({ mode: "open" });
  if (options.cssUrl && !shadow.querySelector("link[data-cap]")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.dataset.cap = "1";
    link.href = options.cssUrl;
    shadow.appendChild(link);
  }
  const host = document.createElement("div");
  host.className = "settings-mount";
  shadow.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(SettingsApp));
  const handle = { root, shadowRoot: shadow };
  mounted.set(el, handle);
  return { shadowRoot: shadow };
}
