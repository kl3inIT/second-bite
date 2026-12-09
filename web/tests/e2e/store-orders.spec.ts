import { expect, test, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./axe";
import { hydrated } from "./hydration";
import { pinHere, TASCO_MALL } from "./pin";

test.use({ locale: "vi-VN", permissions: ["geolocation"], geolocation: TASCO_MALL });
// Each test signs in and opens a store first, which takes a while when the projects run side by side.
test.setTimeout(90_000);

/** Signs in with the stub's right code, opens a store of that name and returns its identifier. */
async function storeNamed(
  page: Page,
  who: string,
  testInfo: { project: { name: string } },
  name: string,
) {
  await page.goto(`/vi/sign-in/email?returnTo=${encodeURIComponent("/open-store")}`);
  await (
    await hydrated(page.getByLabel("Email"))
  ).fill(`${who}.${testInfo.project.name}@example.com`);
  await page.getByRole("button", { name: "Gửi mã" }).click();
  await page.getByLabel("Mã đăng nhập 6 số").fill("123456");
  await (await hydrated(page.getByLabel("Tên quán"))).fill(name);
  await page.getByLabel("Số điện thoại").fill("0912345678");
  await page.getByLabel("Địa chỉ quán").fill("Tầng 1, Tasco Mall");
  await pinHere(page);
  await page.getByRole("button", { name: "Tạo quán" }).click();
  await expect(page).toHaveURL(/\/vi\/stores\/se-1-/, { timeout: 20_000 });
  return page.url().split("/").pop() ?? "";
}

/**
 * Stands in for what headless Chromium lacks: the browser's prompt, which it answers before a page asks, and a push
 * service behind `PushManager`. Notifications start undecided and are allowed when the page asks; the tab
 * remembers that, and the subscription, across its pages. The service worker is registered for real.
 */
async function browserAllowsPush(page: Page) {
  await page.addInitScript(() => {
    const allowed = "test.notifications";
    const subscribed = "test.subscribed";
    Object.defineProperty(Notification, "permission", {
      get: () => sessionStorage.getItem(allowed) ?? "default",
    });
    Notification.requestPermission = async () => {
      sessionStorage.setItem(allowed, "granted");
      return "granted";
    };
    const subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
      options: {
        applicationServerKey: null as PushSubscriptionOptionsInit["applicationServerKey"],
      },
      toJSON: () => ({ endpoint: subscription.endpoint, keys: { p256dh: "BTest", auth: "test" } }),
      unsubscribe: async () => true,
    };
    PushManager.prototype.getSubscription = async () =>
      (sessionStorage.getItem(subscribed) ? subscription : null) as PushSubscription | null;
    PushManager.prototype.subscribe = async (options) => {
      sessionStorage.setItem(subscribed, "1");
      subscription.options.applicationServerKey = options?.applicationServerKey ?? null;
      return subscription as unknown as PushSubscription;
    };
  });
}

const row = (page: Page, text: RegExp | string) =>
  page.getByRole("listitem").filter({ hasText: text });

// SEC-78 › The seller's order tab (Figma Q5, Q5b to Q5g), and SEC-102 › its steps and the order's own page (Q5h to
// Q5k): the orders of a day, prepared, marked ready and handed over.
test.describe("the order tab of a store", () => {
  test("opens the scanner of an order's code, and says when there is no camera", async ({
    page,
  }, testInfo) => {
    await storeNamed(page, "kim", testInfo, "Tiệm có đơn");
    await page.getByRole("link", { name: "Đơn", exact: true }).click();

    await page.getByRole("button", { name: "Quét mã đơn" }).click();
    const dialog = page.getByRole("dialog", { name: "Quét mã đơn" });
    await expect(dialog.getByText("Đưa mã QR của khách vào khung")).toBeVisible();
    // The check runs with no camera and no permission to ask for one.
    await expect(dialog.getByText(/Chưa mở được camera/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await dialog.getByRole("button", { name: "Đóng" }).click();
    await expect(dialog).toHaveCount(0);
  });

  // The seller card stays hidden; a browser already allowed to notify still renews its topics.
  test("hides the seller notification card and quietly renews allowed notices", async ({
    page,
  }, testInfo) => {
    await browserAllowsPush(page);
    const store = await storeNamed(page, "nhi", testInfo, "Tiệm báo đơn");
    const publicKey = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/push/key"),
    );
    await page.getByRole("link", { name: "Đơn", exact: true }).click();
    await (await publicKey).finished();

    const card = page.getByRole("region", { name: "Bật thông báo đơn mới" });
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Bật thông báo", exact: true })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // Simulate permission granted before this visit, without invoking a permission prompt on the page.
    await page.evaluate(() => sessionStorage.setItem("test.notifications", "granted"));
    await page.reload();
    const tickets = async () => {
      const response = await page.request.get("/api/__stub/push/subscriptions");
      const { subscriptions } = (await response.json()) as {
        subscriptions: { tickets: string[] }[];
      };
      return subscriptions
        .flatMap((each) => each.tickets)
        .filter((each) => each === `tk-seller:${store}`);
    };
    await expect.poll(async () => (await tickets()).length).toBe(1);
    await expect(card).toHaveCount(0);
    await expect(page.getByText("Máy này đang nhận thông báo đơn mới.")).toHaveCount(0);

    await page.reload();
    await expect.poll(async () => (await tickets()).length).toBe(2);
    await expect(card).toHaveCount(0);
  });

  test("lists the day's orders with who ordered them, in four tabs", async ({ page }, testInfo) => {
    const store = await storeNamed(page, "ha", testInfo, "Tiệm có đơn");
    await page.getByRole("link", { name: "Đơn", exact: true }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Đơn" })).toBeVisible();
    // The tabs count the orders; the title no longer repeats them (Figma L2, SEC-158).
    await expect(page.getByText("Chuẩn bị 3 · sẵn sàng 1")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Chuẩn bị · 3" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("link", { name: "Sẵn sàng · 1" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đã giao · 1" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đã hủy · 1" })).toBeVisible();

    const held = row(page, "Lê Thu Hà · 0905111222");
    await expect(held).toContainText("Cơm sườn nướng");
    await expect(held).toContainText(/#SB-\d+/);
    await expect(held).toContainText("1 suất");
    await expect(held).toContainText("30.000đ");
    await expect(
      held.getByRole("button", { name: "Sao chép số điện thoại 0905111222" }),
    ).toBeVisible();
    await expect(row(page, "Nguyễn An · 0912345678")).toContainText("2 túi");
    await expect(row(page, "Nguyễn An · 0912345678")).toContainText("114.000đ");
    // An order being prepared is marked ready first; it is handed over only once it is ready.
    await expect(held.getByRole("button", { name: "Báo sẵn sàng" })).toBeVisible();
    await expect(held.getByRole("button", { name: "Đã giao" })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("link", { name: "Sẵn sàng · 1" }).click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders\\?tab=ready`));
    const ready = row(page, "Đỗ Hương · 0966333444");
    await expect(ready.getByRole("button", { name: "Đã giao" })).toBeVisible();
    await expect(ready.getByRole("button", { name: "Báo sẵn sàng" })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("link", { name: "Đã giao · 1" }).click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders\\?tab=delivered`));
    await expect(page.getByText("Hôm nay 1 đơn · 57.000đ")).toBeVisible();
    await expect(
      row(page, "Phạm Quốc Bảo · 0933222888").getByRole("button", { name: "Hoàn tác" }),
    ).toBeVisible();
    // Its customer confirmed "Đã nhận món" themselves; the store sees it delivered, and who confirmed it.
    await expect(row(page, "Phạm Quốc Bảo · 0933222888")).toContainText("Khách xác nhận");
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("link", { name: "Đã hủy · 1" }).click();
    await expect(row(page, "Võ Lan · 0900123456")).toContainText(
      "Khách tự hủy trên trang người dùng",
    );
    // A customer's own cancelling is not the seller's to take back.
    await expect(
      row(page, "Võ Lan · 0900123456").getByRole("button", { name: "Hoàn tác" }),
    ).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // The order its customer confirmed reads as delivered on its own page, saying the customer confirmed it.
    await page.getByRole("link", { name: "Đã giao · 1" }).click();
    await row(page, "Phạm Quốc Bảo · 0933222888")
      .getByRole("link", { name: "Túi bánh mì và croissant" })
      .click();
    await expect(page.getByRole("heading", { name: "Đã giao cho khách" })).toBeVisible();
    await expect(page.getByText(/^Khách tự xác nhận đã nhận lúc \d\d:\d\d$/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test("marks an order ready, hands it over and takes it back", async ({ page }, testInfo) => {
    // An address no other spec signs in with, so no other test shares its account (SEC-125).
    const store = await storeNamed(page, "nhung", testInfo, "Tiệm có đơn");
    await page.goto(`/vi/stores/${store}/orders`);

    await (
      await hydrated(
        row(page, "Lê Thu Hà · 0905111222").getByRole("button", { name: "Báo sẵn sàng" }),
      )
    ).click();
    await expect(page.getByRole("link", { name: "Chuẩn bị · 2" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sẵn sàng · 2" })).toBeVisible();
    await expect(row(page, "Lê Thu Hà · 0905111222")).toHaveCount(0);

    await page.getByRole("link", { name: "Sẵn sàng · 2" }).click();
    await (
      await hydrated(row(page, "Lê Thu Hà · 0905111222").getByRole("button", { name: "Đã giao" }))
    ).click();
    await expect(page.getByText("Đã giao cho Lê Thu Hà")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sẵn sàng · 1" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đã giao · 2" })).toBeVisible();
    await expect(row(page, "Lê Thu Hà · 0905111222")).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    // Taking the hand-over back opens the order again, which is being prepared.
    await page.getByRole("button", { name: "Hoàn tác" }).click();
    await expect(page.getByRole("link", { name: "Chuẩn bị · 3" })).toBeVisible();
    await page.getByRole("link", { name: "Chuẩn bị · 3" }).click();
    await expect(row(page, "Lê Thu Hà · 0905111222")).toBeVisible();
  });

  // #286: staff who gave the food over but pressed nothing before the window ran out still confirm it, from the
  // cancelled tab or the order's own page, and "Hoàn tác" returns it to the cancelled tab.
  test("confirms an expired order handed over late, and takes it back", async ({
    page,
  }, testInfo) => {
    const store = await storeNamed(page, "muon", testInfo, "Tiệm có đơn hết giờ");
    await page.goto(`/vi/stores/${store}/orders?tab=cancelled`);

    const late = row(page, "Bùi Mai · 0977111333");
    await expect(late).toContainText(
      /Hết giờ nhận · vẫn xác nhận đã giao được đến \d\d:\d\d \d\d\/\d\d/,
    );
    await expect(late.getByRole("button", { name: "Xác nhận đã giao" })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: testInfo.outputPath("late-cancelled-tab.png"), fullPage: true });

    await (await hydrated(late.getByRole("link"))).first().click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders/or-9-`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quá giờ nhận");
    // The list stays mounted, hidden, behind the order's page: only the page's own line is visible.
    await expect(
      page.getByText(/^Hết giờ nhận · vẫn xác nhận đã giao được đến/).filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Xác nhận đã giao" })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: testInfo.outputPath("late-order-page.png"), fullPage: true });

    await page.goto(`/vi/stores/${store}/orders?tab=cancelled`);
    await (await hydrated(late.getByRole("button", { name: "Xác nhận đã giao" }))).click();
    await expect(page.getByText("Đã giao cho Bùi Mai")).toBeVisible();
    await expect(page.getByRole("link", { name: "Đã giao · 1" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đã hủy · 0" })).toBeVisible();
    await expect(late).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("late-handed-over.png"), fullPage: true });

    await page.getByRole("button", { name: "Hoàn tác" }).click();
    await expect(page.getByRole("link", { name: "Đã hủy · 1" })).toBeVisible();
    await expect(late.getByRole("button", { name: "Xác nhận đã giao" })).toBeVisible();
  });

  // #286: confirmed from the page of an order of an earlier day, the list it returns to is that day's, where the
  // order is and "Hoàn tác" takes it back.
  test("confirms from its page an order of yesterday handed over late, and takes it back", async ({
    page,
  }, testInfo) => {
    const store = await storeNamed(page, "homqua", testInfo, "Tiệm có đơn hôm qua");
    const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(
      new Date(Date.now() - 86_400_000),
    );
    await page.goto(`/vi/stores/${store}/orders?day=${yesterday}&tab=cancelled`);

    const late = row(page, "Đỗ Hạnh · 0966000111");
    await (await hydrated(late.getByRole("link"))).first().click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders/or-10-`));
    await (await hydrated(page.getByRole("button", { name: "Xác nhận đã giao" }))).click();

    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders\\?day=${yesterday}&undo=`));
    await expect(page.getByText("Đã giao cho Đỗ Hạnh")).toBeVisible();
    await page.getByRole("button", { name: "Hoàn tác" }).click();
    await expect(page.getByRole("link", { name: "Đã hủy · 1" })).toBeVisible();
  });

  // Figma Q5p (SEC-165): an order whose customer deleted their account says so, with no phone to copy or show.
  test("shows a customer who deleted their account without a name or phone", async ({
    page,
  }, testInfo) => {
    const store = await storeNamed(page, "xoa", testInfo, "Tiệm có khách đã xoá");
    await page.goto(`/vi/stores/${store}/orders?tab=delivered`);

    const gone = row(page, "Khách đã xoá tài khoản");
    await expect(gone).toContainText("Cơm sườn nướng");
    await expect(gone.getByRole("button", { name: /Sao chép số điện thoại/ })).toHaveCount(0);
    await expect(gone).not.toContainText(" · ");
    await expectNoSeriousA11yViolations(page);

    await (await hydrated(gone.getByRole("link"))).first().click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders/or-7-`));
    await expect(
      page.getByRole("region", { name: "Khách", exact: true }).getByText("Khách đã xoá tài khoản"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Sao chép số điện thoại/ })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test("opens an order's own page, with its steps and the next one", async ({ page }, testInfo) => {
    const store = await storeNamed(page, "hong", testInfo, "Tiệm có đơn");
    await page.goto(`/vi/stores/${store}/orders`);

    await (await hydrated(row(page, "Lê Thu Hà · 0905111222").getByRole("link"))).first().click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders/or-1-`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Đơn mới · đang chuẩn bị");
    const track = page.getByRole("list", { name: "Các bước của đơn" });
    await expect(track.getByRole("listitem").filter({ hasText: "Chuẩn bị" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await expect(page.getByText("Món đã đặt · 1 phần")).toBeVisible();
    await expect(page.getByText("Lê Thu Hà", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Đã giao" })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);

    await (await hydrated(page.getByRole("button", { name: "Báo sẵn sàng" }))).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Đã báo sẵn sàng · chờ khách đến",
    );
    await expect(track.getByRole("listitem").filter({ hasText: "Sẵn sàng" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("button", { name: "Đã giao" }).click();
    await expect(page).toHaveURL(new RegExp(`/vi/stores/${store}/orders\\?undo=`));
    await expect(page.getByText("Đã giao cho Lê Thu Hà")).toBeVisible();
  });

  // SEC-211 › Figma F3: an order of food given away free has nothing to take at the counter.
  test("says nothing is charged for an order of free food", async ({ page }, testInfo) => {
    const store = await storeNamed(page, "mienphi", testInfo, "Tiệm có đơn miễn phí");
    await page.goto(`/vi/stores/${store}/orders/or-8-${store}`);

    await expect(page.getByText("Cơm suất tặng", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Không thu tiền", { exact: true })).toBeVisible();
    await expect(page.getByText("Thu tại quầy", { exact: true })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  // Figma Q5p, O3p (SEC-84): the store reads the problem a customer reported and answers it once.
  test("answers the problem a customer reported with a collected order", async ({
    page,
  }, testInfo) => {
    const store = await storeNamed(page, "khiem", testInfo, "Tiệm có đơn");
    const orderId = `or-4-${store}`;
    await page.request.post(`/api/__stub/problem/${orderId}`, {
      data: { kind: "missing_item", note: "Thiếu 1 bánh croissant" },
    });
    await page.goto(`/vi/stores/${store}/orders/${orderId}`);

    const card = page.getByRole("region", { name: "Khách báo: Thiếu món" });
    await expect(card).toBeVisible();
    await expect(card.getByText(/^“Thiếu 1 bánh croissant” · /)).toBeVisible();
    const send = await hydrated(card.getByRole("button", { name: "Gửi trả lời" }));
    // A blank answer is said at its field.
    await send.click();
    await expect(card.getByText("Viết câu trả lời cho khách, từ 1 đến 500 ký tự.")).toBeVisible();
    await card.getByLabel("Trả lời khách").fill("Xin lỗi bạn, lần tới quán gửi lại 1 bánh.");
    await expectNoSeriousA11yViolations(page);
    await send.click();

    await expect(card.getByText("Xin lỗi bạn, lần tới quán gửi lại 1 bánh.")).toBeVisible();
    await expect(card.getByText(/^Quán đã trả lời lúc /)).toBeVisible();
    await expect(card.getByRole("button", { name: "Gửi trả lời" })).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  // Figma G1 (SEC-82): any of the store's people tells the team what is hard, from the store's menu.
  test("sends the team feedback from the store's menu", async ({ page }, testInfo) => {
    const store = await storeNamed(page, "gopy", testInfo, "Quán góp ý");
    await page.goto(`/vi/stores/${store}`);

    await (await hydrated(page.getByRole("button", { name: "Quán góp ý", exact: true }))).click();
    await page.getByRole("menuitem", { name: "Góp ý cho Second Bite" }).click();
    const box = page.getByRole("dialog", { name: "Góp ý cho Second Bite" });
    await expect(box.getByText(/^Chỗ nào làm quán bị kẹt/)).toBeVisible();
    // Sent blank, it says so at the field.
    await box.getByRole("button", { name: "Gửi góp ý" }).click();
    await expect(box.getByText("Viết góp ý từ 1 đến 1.000 ký tự.")).toBeVisible();
    await box.getByLabel("Góp ý của quán").fill("Lúc đông khách khó tìm nút Đã giao.");
    await expectNoSeriousA11yViolations(page);
    await box.getByRole("button", { name: "Gửi góp ý" }).click();

    await expect(page.getByText("Đã gửi góp ý. Cảm ơn quán!")).toBeVisible();
    await expect(box).toHaveCount(0);
  });

  test("cancels an order with a reason, which the cancelled tab shows", async ({
    page,
  }, testInfo) => {
    const store = await storeNamed(page, "minh", testInfo, "Tiệm có đơn");
    await page.goto(`/vi/stores/${store}/orders`);

    await (
      await hydrated(row(page, "Trần Minh · 0987654321").getByRole("button", { name: "Hủy đơn" }))
    ).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Hủy đơn của Trần Minh?")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Không nghe máy" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expectNoSeriousA11yViolations(page);

    await dialog.getByRole("button", { name: "Lý do khác" }).click();
    await dialog.getByLabel("Ghi lý do").fill("Khách đổi ý");
    await dialog.getByRole("button", { name: "Hủy đơn", exact: true }).click();

    await expect(page.getByRole("link", { name: "Chuẩn bị · 2" })).toBeVisible();
    await page.getByRole("link", { name: "Đã hủy · 2" }).click();
    await expect(row(page, "Trần Minh · 0987654321")).toContainText(
      "Lý do: Lý do khác · Khách đổi ý",
    );
    await row(page, "Trần Minh · 0987654321").getByRole("button", { name: "Hoàn tác" }).click();
    await expect(page.getByRole("link", { name: "Đã hủy · 1" })).toBeVisible();
  });

  test("searches by phone number and picks another day", async ({ page }, testInfo) => {
    const store = await storeNamed(page, "lan", testInfo, "Tiệm có đơn");
    await page.goto(`/vi/stores/${store}/orders`);

    await (await hydrated(page.getByLabel("Tìm đơn"))).fill("0912");
    await expect(page).toHaveURL(/q=0912/);
    await expect(page.getByText("1 kết quả")).toBeVisible();
    await expect(row(page, "Nguyễn An · 0912345678")).toBeVisible();
    await expect(row(page, "Lê Thu Hà · 0905111222")).toHaveCount(0);

    await page.getByLabel("Tìm đơn").fill("xyz");
    await expect(page.getByText("Không có đơn nào khớp “xyz”.")).toBeVisible();
    await page.getByLabel("Tìm đơn").fill("");
    await expect(row(page, "Lê Thu Hà · 0905111222")).toBeVisible();

    await page.getByRole("link", { name: "Ngày trước" }).click();
    await expect(page).toHaveURL(/day=\d{4}-\d{2}-\d{2}/);
    await expect(page.getByText("Chưa có đơn nào đang chuẩn bị ngày này.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Chuẩn bị · 0" })).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("button", { name: /^Chọn ngày/ }).click();
    await expect(page.getByRole("link", { name: "Hôm nay" })).toBeVisible();
    await expect(page.getByRole("grid")).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole("link", { name: "Hôm nay" }).click();
    await expect(page.getByRole("link", { name: "Chuẩn bị · 3" })).toBeVisible();
  });
});
