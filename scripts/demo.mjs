// 离线确定性演示：不启浏览器、不连网络，只跑表单核心逻辑并打印机器可读的行。
// 运行：node scripts/demo.mjs（或 npm run demo），结果写入 docs/checks/demo-output.txt，末行 DEMO_EXIT=0。
// 源码是 TS，这里用 esbuild（package.json 已声明）把入口打进内存再 import，避免任何全局安装。
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// 默认写回源码里的 docs/；--out <目录> 时随截图一起落到对外发布快照
const OUT_DIR = process.argv.includes("--out") ? resolve(ROOT, process.argv[process.argv.indexOf("--out") + 1]) : ROOT;
const OUT = resolve(OUT_DIR, "docs/checks/demo-output.txt");
const lines = [];
const log = (line) => {
  lines.push(line);
  console.log(line);
};

/** 与 JoinPage 一致的内存版 sessionStorage，便于离线验证暂存白名单。 */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    clear: () => map.clear()
  };
}

const ENTRY = [
  "export { validateCompany, validateIntent, validateContact, validateAll, hasErrors, INTRO_MAX, countChars } from \"./src/lib/validation.ts\";",
  "export { saveDraft, loadDraft, DRAFT_STORAGE_KEY } from \"./src/lib/draft.ts\";",
  "export { createMockApi, buildPayload, readUtm, DUPLICATE_APPLICATION_NO, DUPLICATE_MOBILE } from \"./src/lib/api.ts\";",
  "export { EMPTY_FORM } from \"./src/types.ts\";"
].join("\n");

async function loadLib() {
  const result = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT, loader: "ts" },
    bundle: true,
    format: "esm",
    write: false,
    platform: "node",
    define: { "import.meta.env.VITE_JOIN_API_BASE": "undefined" }
  });
  const code = result.outputFiles[0].text;
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

const lib = await loadLib();

/* 1. 空表单逐字段校验 */
const cap = "ABCD";
const emptyCompany = lib.validateCompany(lib.EMPTY_FORM.company);
const emptyIntent = lib.validateIntent(lib.EMPTY_FORM.intent);
const emptyContact = lib.validateContact({ ...lib.EMPTY_FORM.contact, captcha: cap }, cap);
const emptyErrors = [Object.keys(emptyCompany).length, Object.keys(emptyIntent).length, Object.keys(emptyContact).length];
const emptyAll = lib.validateAll({ ...lib.EMPTY_FORM, contact: { ...lib.EMPTY_FORM.contact, captcha: cap } }, cap);
log("[1] empty_form company=" + emptyErrors[0] + " intent=" + emptyErrors[1] + " contact=" + emptyErrors[2] + " total=" + emptyAll.length);
log("[1b] empty_form messages=" + JSON.stringify(emptyAll));

/* 2. 企业简介 500 字上限与计数（输入框用 maxlength 截断，校验按码点计数） */
const long = "专".repeat(501);
const clamped = Array.from(long).slice(0, lib.INTRO_MAX).join("");
const introError = lib.validateCompany({ ...lib.EMPTY_FORM.company, company_name: "游隼数据科技有限公司", intro: long }).intro;
log("[2] intro_limit max=" + lib.INTRO_MAX + " input_len=" + lib.countChars(long) + " input_has_error=" + Boolean(introError) + " clamped_len=" + lib.countChars(clamped) + " counter=\"" + lib.countChars(clamped) + " / " + lib.INTRO_MAX + "\"");

/* 3. 会话暂存白名单：不出现手机号与验证码 */
const storage = memoryStorage();
const mobile = "13800138000";
const sms = "654321";
const filled = {
  ...lib.EMPTY_FORM,
  company: { ...lib.EMPTY_FORM.company, company_name: "游隼数据科技有限公司", intro: clamped.slice(0, 32) },
  contact: { ...lib.EMPTY_FORM.contact, contact_name: "林知远", mobile, sms_code: sms, captcha: cap, agreed: true }
};
lib.saveDraft(filled, storage);
const raw = storage.getItem(lib.DRAFT_STORAGE_KEY) ?? "";
const restored = lib.loadDraft(lib.EMPTY_FORM, storage);
log("[3] draft_has_mobile=" + raw.includes(mobile) + " draft_has_sms=" + raw.includes(sms) + " draft_has_captcha=" + raw.includes(cap) + " draft_len=" + raw.length + " restored_mobile=\"" + restored.contact.mobile + "\"");

/* 4. duplicate 编号规则：预置号返回既有编号，新号首次 created、二次 duplicate 且编号不变 */
const api = lib.createMockApi({ duplicateMobiles: [lib.DUPLICATE_MOBILE], rand: () => 0.5 });
const payloadFor = (m) => lib.buildPayload({ ...lib.EMPTY_FORM, contact: { ...lib.EMPTY_FORM.contact, mobile: m } }, {});
const preset = await api.submit(payloadFor(lib.DUPLICATE_MOBILE));
const presetAgain = await api.submit(payloadFor(lib.DUPLICATE_MOBILE));
const fresh = await api.submit(payloadFor("13700002222"));
const freshAgain = await api.submit(payloadFor("13700002222"));
log("[4] duplicate_preset status=" + preset.status + " no=" + preset.application_no + " repeat_no=" + presetAgain.application_no);
log("[5] first_submit status=" + fresh.status + " no=" + fresh.application_no);
log("[6] repeat_submit status=" + freshAgain.status + " no=" + freshAgain.application_no + " same_as_first=" + (freshAgain.application_no === fresh.application_no));

/* 5. utm 只取三个参数并按契约进请求体 */
const utm = lib.readUtm("?utm_source=poster&utm_medium=qrcode&utm_campaign=autumn&x=1");
const payload = lib.buildPayload(lib.EMPTY_FORM, utm);
log("[7] utm " + JSON.stringify(payload.utm) + " form_version=" + payload.form_version);

const expectations = [
  emptyAll.length >= 5,
  lib.countChars(clamped) === 500 && Boolean(introError),
  !raw.includes(mobile) && !raw.includes(sms) && !raw.includes(cap),
  preset.status === "duplicate" && preset.application_no === lib.DUPLICATE_APPLICATION_NO,
  presetAgain.application_no === preset.application_no,
  fresh.status === "created" && freshAgain.status === "duplicate" && freshAgain.application_no === fresh.application_no,
  payload.utm.utm_source === "poster" && payload.utm.utm_campaign === "autumn"
];
const failed = expectations.filter((ok) => !ok).length;
log("[summary] checks=" + expectations.length + " failed=" + failed);
log("DEMO_EXIT=" + (failed === 0 ? 0 : 1));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
if (failed !== 0) process.exitCode = 1;
