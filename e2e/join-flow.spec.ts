import { expect, test, type Page } from "@playwright/test";

const COMPANY = "游隼数据科技有限公司";
const INTRO = "面向制造业的数据治理与工业软件服务商，服务 120 家规上企业。";
// mock 预置的那条既有申请编号（src/lib/api.ts 的 DUPLICATE_APPLICATION_NO）；e2e 在 node 侧，故在此复写一份
const DUPLICATE_APPLICATION_NO = "JN-2026-004271";

async function pickOption(page: Page, itemLocator: ReturnType<Page["locator"]>, label: string) {
  await itemLocator.locator(".t-input__inner").first().click();
  await page.locator(".t-select-option", { hasText: label }).first().click();
}

function monthLabel(): string {
  const now = new Date();
  return `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`;
}

function formItem(page: Page, label: string) {
  return page.locator(".t-form__item").filter({ hasText: label }).first();
}

async function fillStep1(page: Page) {
  await page.getByTestId("field-company_name").locator("input").fill(COMPANY);
  await page.getByTestId("field-intro").fill(INTRO);
  await pickOption(page, formItem(page, "产业方向"), "数字经济");
  await pickOption(page, formItem(page, "企业规模"), "50-199 人");
  await pickOption(page, formItem(page, "成立年份"), String(new Date().getFullYear() - 10));
}

async function fillStep2(page: Page) {
  await page.locator(".t-checkbox__label", { hasText: "办公工位" }).first().click();
  await formItem(page, "预计工位数").locator("input.t-input__inner").fill("18");
  await pickOption(page, formItem(page, "预计入驻月份"), monthLabel());
  await page.locator(".t-radio__label", { hasText: "会员推荐" }).first().click();
}

async function goToStep(page: Page, step: number) {
  await expect(page.locator(`[data-step="${step}"]`)).toBeVisible();
}

test("三步表单走完并提交成功，sessionStorage 不含手机号与验证码", async ({ page }) => {
  await page.goto("/join?utm_source=test&utm_medium=e2e&utm_campaign=ac1");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await goToStep(page, 1);

  // 步骤 1 校验：必填为空时无法进入第 2 步
  await page.getByTestId("btn-next").click();
  await expect(page.getByTestId("step-error-banner")).toBeVisible();
  await expect(page.locator(".t-form__item", { hasText: "企业名称" }).first()).toContainText("请填写企业名称");
  await expect(page.locator("[data-step=\"2\"]")).toHaveCount(0);

  await fillStep1(page);
  await expect(page.getByTestId("intro-counter")).toHaveText(`${INTRO.length} / 500`);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 2);

  // 步骤 2 校验：未勾选意向不能进第 3 步
  await page.getByTestId("btn-next").click();
  await expect(page.getByTestId("step-error-banner")).toBeVisible();
  await expect(page.locator("[data-step=\"3\"]")).toHaveCount(0);
  await fillStep2(page);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 3);

  // 步骤 3：验证码 / 手机号 / 倒计时
  await page.getByTestId("field-contact_name").locator("input").fill("林知远");
  await page.locator(".t-radio__label", { hasText: "创始人 / 合伙人" }).first().click();
  await page.getByTestId("field-mobile").locator("input").fill("13800138000");
  await page.getByTestId("sms-send").click();
  await expect(page.getByTestId("sms-send")).toHaveText("60 秒后重新获取");
  // TDesign 用 div 渲染按钮并把 disabled 当成自定义属性，故断言 t-is-disabled 与 disabled 属性
  await expect(page.getByTestId("sms-send")).toHaveClass(/t-is-disabled/);
  await expect(page.getByTestId("sms-send")).toHaveAttribute("disabled", "");

  // 暂存白名单：等到 sessionStorage 出现意向字段后再断言，不含手机号与验证码
  const draft = await page.evaluate(() => window.sessionStorage.getItem("join.form.draft.v1") ?? "");
  expect(draft).toContain("office_space");
  expect(draft).toContain(COMPANY);
  expect(draft).not.toContain("13800138000");
  expect(draft).not.toContain("captcha");

  await page.getByTestId("field-sms_code").locator("input").fill("654321");
  const captcha = (await page.getByTestId("captcha-box").getAttribute("aria-label")) ?? "";
  const code = captcha.split("当前 ")[1].split("）")[0];
  await page.getByTestId("field-captcha").locator("input").fill(code);
  await page.getByTestId("field-agreed").locator(".t-checkbox__input").click();

  await expect(page.getByTestId("summary")).toContainText("138****8000");
  await page.getByTestId("btn-submit").click();
  await expect(page.getByTestId("success-card")).toBeVisible();
  await expect(page.getByTestId("application-no")).toHaveText(/^JN-\d{4}-\d{6}$/);
  await expect(page.getByTestId("success-sla")).toHaveText("招商顾问将在 2 个工作日内联系您");

  // 提交后清空暂存
  const cleared = await page.evaluate(() => window.sessionStorage.getItem("join.form.draft.v1"));
  expect(cleared).toBeNull();
});

test("已存在申请的手机号再提交，走同一套已收到提示", async ({ page }) => {
  await page.goto("/join");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await page.locator("[data-step=\"1\"]").waitFor();
  await fillStep1(page);
  await page.getByTestId("btn-next").click();
  await page.locator("[data-step=\"2\"]").waitFor();
  await fillStep2(page);
  await page.getByTestId("btn-next").click();
  await page.locator("[data-step=\"3\"]").waitFor();
  await page.getByTestId("field-contact_name").locator("input").fill("林知远");
  await page.locator(".t-radio__label", { hasText: "创始人 / 合伙人" }).first().click();
  await page.getByTestId("field-mobile").locator("input").fill("13900001111");
  await page.getByTestId("field-sms_code").locator("input").fill("654321");
  const aria = (await page.getByTestId("captcha-box").getAttribute("aria-label")) ?? "";
  await page.getByTestId("field-captcha").locator("input").fill(aria.split("当前 ")[1].split("）")[0]);
  await page.getByTestId("field-agreed").locator(".t-checkbox__input").click();
  await page.getByTestId("btn-submit").click();
  await expect(page.getByTestId("success-card")).toHaveAttribute("data-result-status", "duplicate");
  await expect(page.getByTestId("success-title")).toHaveText("您的入会申请已收到，无需重复提交");
  await expect(page.getByTestId("success-sla")).toHaveText("招商顾问将在 2 个工作日内联系您");
  await expect(page.getByTestId("success-card")).toContainText("沿用原申请的编号与处理进度");
  // 编号是 mock 预置的那条既有申请，前端原样展示，不自己拼
  await expect(page.getByTestId("application-no")).toHaveText(DUPLICATE_APPLICATION_NO);
});

test("商业计划书 PDF 上传显示进度并可删除重传", async ({ page }) => {
  await page.goto("/join");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "latin1");
  await page.getByTestId("bp-input").setInputFiles({ name: "business-plan.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("bp-progress")).toHaveAttribute("data-percent", "100");
  await expect(page.getByTestId("bp-name")).toHaveText("business-plan.pdf");
  await page.getByTestId("bp-remove").click();
  await expect(page.getByTestId("bp-attachment")).toHaveCount(0);
  await page.getByTestId("bp-input").setInputFiles({ name: "business-plan-v2.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("bp-name")).toHaveText("business-plan-v2.pdf");
});