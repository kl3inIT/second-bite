import { expect, test, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./axe";
import { hydrated } from "./hydration";

test.use({ locale: "vi-VN" });

/** Signs in as an admin of its own, so the keys of each test stay its own in the stub. */
async function signInAsAdmin(page: Page, name: string) {
  const email = `admin.${name}.${Date.now()}@example.com`;
  const response = await page.request.post("/api/auth/sessions", {
    data: { challengeId: `ch-${encodeURIComponent(email)}`, code: "123456", session: "cookie" },
  });
  expect(response.status()).toBe(201);
  return email;
}

// #281 › the report keys, a page of the settings: a key made by name is shown once with a copy button,
// listed afterwards by its first characters only, and revoked after asking.
test.describe("the report keys", () => {
  test("a key is made, shown once, then revoked", async ({ page, context }, testInfo) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const email = await signInAsAdmin(page, `report-keys.${testInfo.project.name}`);
    await page.goto("/vi/admin/settings/report-keys");

    await expect(page.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Mục cài đặt" })
        .getByRole("link", { name: "Khóa báo cáo" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByText(
        "Một khóa cho phép một chương trình đọc báo cáo, file Excel của báo cáo và báo cáo theo ca mà không cần đăng nhập, như bot gửi báo cáo lúc 8 giờ sáng. Khóa không đọc hay sửa được gì khác.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Chưa có khóa nào")).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await (await hydrated(page.getByRole("button", { name: "Tạo khóa" }))).click();
    const dialog = page.getByRole("dialog", { name: "Tạo khóa báo cáo" });
    await dialog.getByRole("button", { name: "Tạo khóa" }).click();
    await expect(dialog.getByText("Đặt tên cho khóa, tối đa 100 ký tự.")).toBeVisible();
    await expect(dialog.getByLabel("Tên")).toBeFocused();

    await dialog.getByLabel("Tên").fill("Bot báo cáo hằng ngày");
    await dialog.getByRole("button", { name: "Tạo khóa" }).click();

    const shown = page.getByRole("dialog", { name: "Sao chép khóa ngay" });
    const field = shown.getByLabel("Khóa báo cáo");
    await expect(field).toHaveValue(/^sbr_[\w-]{43,}$/);
    const key = await field.inputValue();
    await expect(shown.getByText("Khóa chỉ hiện một lần này")).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: testInfo.outputPath("report-key-shown.png") });

    await shown.getByRole("button", { name: "Sao chép khóa" }).click();
    await expect(shown.getByText("Đã sao chép")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
    await shown.getByRole("button", { name: "Xong" }).click();
    await expect(shown).toBeHidden();

    // Listed by name and first characters, never the key itself.
    const row = page.getByRole("listitem").filter({ hasText: "Bot báo cáo hằng ngày" });
    await expect(row).toContainText(`${key.slice(0, 8)}…`);
    await expect(row).toContainText(email);
    await expect(row).toContainText("Chưa dùng");
    await expect(row).toContainText("Đang hoạt động");
    await page.reload();
    await expect(row).toBeVisible();
    expect(await page.content()).not.toContain(key.slice(8));
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: testInfo.outputPath("report-keys-list.png"), fullPage: true });

    await (
      await hydrated(row.getByRole("button", { name: "Thu hồi Bot báo cáo hằng ngày" }))
    ).click();
    const confirm = page.getByRole("alertdialog", { name: "Thu hồi Bot báo cáo hằng ngày?" });
    await confirm.getByRole("button", { name: "Thu hồi khóa" }).click();
    await expect(page.getByText("Đã thu hồi khóa Bot báo cáo hằng ngày")).toBeVisible();
    await expect(row).toContainText("Đã thu hồi");
    await expect(row.getByRole("button", { name: "Thu hồi Bot báo cáo hằng ngày" })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("report-key-revoked.png"), fullPage: true });
  });

  test("the English page names the shift report in the key description", async ({
    page,
  }, testInfo) => {
    await signInAsAdmin(page, `report-keys-en.${testInfo.project.name}`);
    await page.goto("/en/admin/settings/report-keys");

    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await expect(
      page.getByText(
        "A key lets a program read the reports, the workbook and the shift report without signing in, such as the bot that sends the report at 8 am. It can read or change nothing else.",
      ),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: testInfo.outputPath("report-keys-en.png"), fullPage: true });
  });
});
