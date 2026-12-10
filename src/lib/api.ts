import type { JoinFormState, JoinSubmitPayload, JoinSubmitResult, UtmParams } from "../types";
import { CAPTCHA_CHARS } from "../options";

export const FORM_VERSION = "join-form/1.0.0";
export const SMS_COOLDOWN_SECONDS = 60;
/** 演示环境里「后端已存在的那条申请」的编号：duplicate 分支沿用这条申请的编号，不另外生成。 */
export const DUPLICATE_APPLICATION_NO = "JN-2026-004271";
/** 演示环境里被 mock 视为「后端已存在申请」的手机号（虚构号码）。 */
export const DUPLICATE_MOBILE = "13900001111";

/**
 * 后端对接点。mock 与真实接口必须保持同一份契约：
 *   POST /api/v1/join/applications            提交入会申请，200 created / 200 duplicate
 *   POST /api/v1/join/sms-code                发送短信验证码 { mobile, captcha_ticket }
 *   POST /api/v1/join/captcha                 获取图形验证码 { captcha_ticket, captcha_svg }
 *   POST /api/v1/join/business-plan           上传商业计划书（multipart），返回 file_name/size_kb
 * 环境变量 VITE_JOIN_API_BASE 为空时走 mock；接真接口时把 realApi 换成 fetch 实现即可，页面层无需改动。
 */
export const API_BASE: string = typeof import.meta.env?.VITE_JOIN_API_BASE === "string" ? import.meta.env.VITE_JOIN_API_BASE : "";

export interface JoinApi {
  sendSms(mobile: string): Promise<{ sent: boolean; cooldown_seconds: number }>;
  refreshCaptcha(): Promise<{ captcha_ticket: string }>;
  submit(payload: JoinSubmitPayload): Promise<JoinSubmitResult>;
  uploadBusinessPlan(file: File, onProgress: (percent: number) => void): Promise<void>;
}

export function readUtm(search: string): UtmParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out: UtmParams = {};
  const source = params.get("utm_source");
  const medium = params.get("utm_medium");
  const campaign = params.get("utm_campaign");
  if (source) out.utm_source = source;
  if (medium) out.utm_medium = medium;
  if (campaign) out.utm_campaign = campaign;
  return out;
}

export function buildPayload(state: JoinFormState, utm: UtmParams): JoinSubmitPayload {
  return {
    company: { ...state.company, company_name: state.company.company_name.trim() },
    business_plan_file_name: state.business_plan?.file_name ?? null,
    intent: { ...state.intent, intent_types: [...state.intent.intent_types] },
    contact: {
      contact_name: state.contact.contact_name.trim(),
      title: state.contact.title,
      mobile: state.contact.mobile.trim(),
      sms_code: state.contact.sms_code.trim(),
      wechat: state.contact.wechat.trim()
    },
    utm,
    form_version: FORM_VERSION
  };
}

export function maskMobile(mobile: string): string {
  if (mobile.length !== 11) return mobile;
  return `${mobile.slice(0, 3)}****${mobile.slice(7)}`;
}

export interface MockApiOptions {
  /** 返回 duplicate 的手机号（模拟「后端已有申请」规则）。 */
  duplicateMobiles?: string[];
  /** 预置既有申请的编号，duplicate 分支原样返回（默认 DUPLICATE_APPLICATION_NO）。 */
  duplicateApplicationNo?: string;
  uploadTickMs?: number;
  rand?: () => number;
}

/** mock 接口：行为与契约一致，测试与演示都用它；所有数据均为虚构。 */
export function createMockApi(options: MockApiOptions = {}): JoinApi {
  const duplicateMobiles = new Set(options.duplicateMobiles ?? []);
  const tickMs = options.uploadTickMs ?? 120;
  const rand = options.rand ?? Math.random;
  const issued: string[] = [];
  /** 预置既有申请的编号：同一手机号再次提交时沿用第一次的编号。 */
  const duplicateNo = options.duplicateApplicationNo ?? DUPLICATE_APPLICATION_NO;
  const submittedMobiles = new Map<string, string>(Array.from(duplicateMobiles, (mobile) => [mobile, duplicateNo]));
  let ticketSeq = 0;
  return {
    async sendSms(mobile) {
      if (!/^1[3-9]\d{9}$/.test(mobile)) throw new Error("手机号格式不正确");
      issued.push(mobile);
      return { sent: true, cooldown_seconds: SMS_COOLDOWN_SECONDS };
    },
    async refreshCaptcha() {
      ticketSeq += 1;
      return { captcha_ticket: `cap-${ticketSeq}-${Math.floor(rand() * 1e6)}` };
    },
    async submit(payload) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const now = new Date().toISOString();
      const digits = String(Math.floor(rand() * 900000) + 100000);
      const applicationNo = `JN-${new Date().getFullYear()}-${digits}`;
      const existing = submittedMobiles.get(payload.contact.mobile);
      if (existing) {
        return { status: "duplicate", application_no: existing, advisor_contact_sla_hours: 48, accepted_at: now };
      }
      submittedMobiles.set(payload.contact.mobile, applicationNo);
      return { status: "created", application_no: applicationNo, advisor_contact_sla_hours: 48, accepted_at: now };
    },
    async uploadBusinessPlan(file, onProgress) {
      const steps = [10, 35, 62, 88, 100];
      for (const pct of steps) {
        await new Promise((resolve) => setTimeout(resolve, tickMs));
        if (file.size === 0) throw new Error("文件为空");
        onProgress(pct);
      }
    }
  };
}

export function captchaCharcode(index: number): string {
  return CAPTCHA_CHARS[index % CAPTCHA_CHARS.length];
}