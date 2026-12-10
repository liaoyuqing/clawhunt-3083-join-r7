import { describe, expect, it } from "vitest";
import { EMPTY_FORM } from "../../src/types";
import { countChars, generateCaptchaText, validateCompany, validateContact, validateIntent } from "../../src/lib/validation";
import { readUtm, buildPayload } from "../../src/lib/api";

const goodCompany = { ...EMPTY_FORM.company, company_name: "星途智造科技有限公司", industry: "advanced_manufacturing", scale: "medium", founded_year: "2018", intro: "工业视觉质检设备研发。" };

describe("企业信息校验", () => {
  it("必填项为空时逐字段给出提示", () => {
    const errors = validateCompany(EMPTY_FORM.company);
    expect(Object.keys(errors).sort()).toEqual(["company_name", "founded_year", "industry", "intro", "scale"]);
    expect(errors.company_name).toBe("请填写企业名称");
  });

  it("统一社会信用代码选填，填了则要求 18 位", () => {
    expect(validateCompany({ ...goodCompany, credit_code: "123" }).credit_code).toBeTruthy();
    expect(validateCompany({ ...goodCompany, credit_code: "91310000MA1FL7X23K" }).credit_code).toBeUndefined();
  });

  it("成立年份早于 1900 或晚于今年时报错", () => {
    expect(validateCompany({ ...goodCompany, founded_year: "1899" }).founded_year).toBeTruthy();
    expect(validateCompany({ ...goodCompany, founded_year: String(new Date().getFullYear() + 1) }).founded_year).toBeTruthy();
  });

  it("企业简介 500 字为上限，按 Unicode 码点计数", () => {
    expect(countChars("汉字")).toBe(2);
    expect(countChars("😀")).toBe(1);
    expect(validateCompany({ ...goodCompany, intro: "字".repeat(500) }).intro).toBeUndefined();
    expect(validateCompany({ ...goodCompany, intro: "字".repeat(501) }).intro).toBe("企业简介不超过 500 字（当前 501 字）");
  });

  it("合法企业信息通过", () => {
    expect(validateCompany(goodCompany)).toEqual({});
  });
});

describe("需求意向校验", () => {
  const good = { intent_types: ["office_space"], seats: 12, move_in_month: "2026-03", channel: "referral", referral_note: "" };
  it("空表单报四项", () => {
    const errors = validateIntent(EMPTY_FORM.intent);
    expect(Object.keys(errors).sort()).toEqual(["channel", "intent_types", "move_in_month", "seats"]);
  });
  it("工位数超出 1..500 报错", () => {
    expect(validateIntent({ ...good, seats: 0 }).seats).toBeTruthy();
    expect(validateIntent({ ...good, seats: 501 }).seats).toBeTruthy();
    expect(validateIntent(good)).toEqual({});
  });
});

describe("联系人校验", () => {
  const good = { contact_name: "林知远", title: "founder", mobile: "13800138000", sms_code: "654321", wechat: "", captcha: "Q7KD", agreed: true };
  it("手机号规则", () => {
    expect(validateContact({ ...good, mobile: "12345" }, "Q7KD").mobile).toBe("请填写 11 位手机号");
    expect(validateContact({ ...good, mobile: "12800138000" }, "Q7KD").mobile).toBe("请填写 11 位手机号");
  });
  it("图形验证码不区分大小写", () => {
    expect(validateContact({ ...good, captcha: "q7kd" }, "Q7KD").captcha).toBeUndefined();
    expect(validateContact({ ...good, captcha: "AAAA" }, "Q7KD").captcha).toBe("图形验证码不正确");
  });
  it("未勾选授权报错", () => {
    expect(validateContact({ ...good, agreed: false }, "Q7KD").agreed).toBeTruthy();
  });
  it("全部合法通过", () => {
    expect(validateContact(good, "Q7KD")).toEqual({});
  });
});

describe("utm 与提交体", () => {
  it("readUtm 只取三个 utm 参数", () => {
    expect(readUtm("?utm_source=test&utm_medium=poster&utm_campaign=spring&x=1")).toEqual({ utm_source: "test", utm_medium: "poster", utm_campaign: "spring" });
    expect(readUtm("")).toEqual({});
  });
  it("buildPayload 把 utm 与业务字段一起装进请求体", () => {
    const payload = buildPayload(EMPTY_FORM, { utm_source: "test" });
    expect(payload.utm).toEqual({ utm_source: "test" });
    expect(payload.form_version).toBe("join-form/1.0.0");
    expect(payload.contact.sms_code).toBe("");
  });
  it("图形验证码取值可复现且不含易混字符", () => {
    const code = generateCaptchaText(4, () => 0.99);
    expect(code).toHaveLength(4);
    expect(code).not.toMatch(/[01IO]/);
  });
});
