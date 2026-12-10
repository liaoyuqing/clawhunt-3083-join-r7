import type { JoinFormState } from "../types";

export const DRAFT_STORAGE_KEY = "join.form.draft.v1";

/**
 * 暂存白名单：按「字段路径」显式列出的可暂存字段。
 * 采用白名单（而不是黑名单剥离）是因为手机号、短信验证码、图形验证码与商业计划书附件
 * 即使将来新增同名字段也不会被误存。
 */
export const STORAGE_WHITELIST = [
  "company.company_name",
  "company.credit_code",
  "company.industry",
  "company.scale",
  "company.founded_year",
  "company.intro",
  "intent.intent_types",
  "intent.seats",
  "intent.move_in_month",
  "intent.channel",
  "intent.referral_note",
  "contact.contact_name",
  "contact.title",
  "contact.wechat"
] as const;

/** 明确禁止落盘的字段（手机号 / 短信验证码 / 图形验证码 / 附件 / 授权勾选）。 */
export const STORAGE_DENYLIST = ["contact.mobile", "contact.sms_code", "contact.captcha", "contact.agreed", "business_plan"] as const;

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, source);
}

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const key = keys[i];
    if (typeof cursor[key] !== "object" || cursor[key] === null) cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[keys[keys.length - 1]] = value;
}

/** 从全量表单里抽出可暂存的部分（只包含白名单字段）。 */
export function pickStorable(state: JoinFormState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const source = state as unknown as Record<string, unknown>;
  for (const path of STORAGE_WHITELIST) {
    const value = getPath(source, path);
    if (value === undefined) continue;
    setPath(out, path, value);
  }
  return out;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveDraft(state: JoinFormState, storage?: StorageLike | null): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ version: 1, saved_at: new Date().toISOString(), data: pickStorable(state) }));
  } catch {
    /* 存储配额或隐私模式失败时静默降级，不影响填写 */
  }
}

/** 读取暂存并合并到空白表单；手机号、验证码、图形码、附件、授权勾选一律回落为空值。 */
export function loadDraft(empty: JoinFormState, storage?: StorageLike | null): JoinFormState {
  const target = resolveStorage(storage);
  if (!target) return empty;
  let raw: string | null = null;
  try {
    raw = target.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return empty;
  }
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as { data?: Record<string, unknown> };
    const data = parsed?.data ?? {};
    const merged: Record<string, unknown> = JSON.parse(JSON.stringify(empty));
    for (const path of STORAGE_WHITELIST) {
      const value = getPath(data, path);
      if (value !== undefined) setPath(merged, path, value);
    }
    return merged as unknown as JoinFormState;
  } catch {
    return empty;
  }
}

export function clearDraft(storage?: StorageLike | null): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
