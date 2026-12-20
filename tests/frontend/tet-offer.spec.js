import { test, expect } from "@playwright/test";

async function setup(page, { staff = false, fail = false } = {}) {
  let loggedIn = false,
    writes = 0;
  const user = {
    id: "user",
    name: "Customer",
    email: "customer@example.test",
    roles: staff ? ["admin"] : [],
    permissions: staff ? ["catalog.read"] : [],
  };
  await page.context().route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { data: { csrfToken: "tet-test" } } });
    if (path.endsWith("/auth/me") || path.endsWith("/admin/me"))
      return route.fulfill(
        loggedIn
          ? { json: { data: user } }
          : { status: 401, json: { error: { message: "Guest" } } },
      );
    if (path.endsWith("/auth/login")) {
      if (fail)
        return route.fulfill({
          status: 401,
          json: { error: { message: "Thông tin đăng nhập không đúng." } },
        });
      loggedIn = true;
      return route.fulfill({ json: { data: user } });
    }
    if (route.request().method() !== "GET") writes++;
    if (path.endsWith("/products"))
      return route.fulfill({
        json: {
          data: [],
          meta: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
        },
      });
    return route.fulfill({ json: { data: [] } });
  });
  return () => writes;
}
async function login(page) {
  await page.goto("/#/info/support");
  await page.locator(".tet-offer-dialog .modal-close").click();
  await page
    .locator(".top-account")
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=email]").fill("customer@example.test");
  await dialog.locator("[name=password]").fill("abcdef");
  await dialog.locator("[type=submit]").click();
}
test("tet offer appears on load and login; ordinary close does not suppress it on reload", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/#/info/support");
  await expect(page.locator(".tet-offer-dialog")).toBeVisible();
  await login(page);
  const popup = page.locator(".tet-offer-dialog");
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("TẾT RỘN RÀNG");
  await expect(popup.locator("img")).toHaveCount(3);
  await popup
    .locator("img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await popup.locator(".modal-close").focus();
  await page.keyboard.press("Shift+Tab");
  await expect(popup.locator(".tet-offer-snooze")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".account-layout")).toBeVisible();
  await expect(popup).toBeVisible();
});
test("tet product call to action closes the offer and opens catalog without shopping writes", async ({
  page,
}) => {
  const writes = await setup(page);
  await login(page);
  await page.locator(".tet-offer-cta").click();
  await expect(page).toHaveURL(/#\/catalog$/);
  await expect(page.locator(".tet-offer-dialog")).toHaveCount(0);
  expect(writes()).toBe(0);
});
test("tet offer is not shown after failed login", async ({ page }) => {
  await setup(page, { fail: true });
  await login(page);
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(
    "Thông tin đăng nhập không đúng.",
  );
  await expect(page.locator(".tet-offer-dialog")).toHaveCount(0);
});
test("tet offer is not shown in a staff workspace", async ({ page }) => {
  await setup(page, { staff: true });
  await login(page);
  await expect(page).toHaveURL(/#\/admin$/);
  await expect(page.locator(".tet-offer-dialog")).toHaveCount(0);
});

for (const method of ["close-button", "later", "backdrop"]) {
  test(`tet offer dismisses with ${method}`, async ({ page }) => {
    await setup(page);
    await login(page);
    const popup = page.locator(".tet-offer-dialog");
    await expect(popup).toBeVisible();
    if (method === "backdrop")
      await page
        .locator(".tet-offer-overlay")
        .click({ position: { x: 3, y: 3 } });
    else
      await popup
        .locator(method === "later" ? ".tet-offer-later" : ".modal-close")
        .click();
    await expect(popup).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  });
}

test("tet flowers and fireworks animate only while the popup is open", async ({
  page,
}, info) => {
  await setup(page);
  await login(page);
  const effects = page.locator(".tet-festive-effects"),
    canvas = page.locator(".tet-fireworks");
  await expect(effects).toBeVisible();
  await expect(canvas).toHaveAttribute("data-running", "true");
  await expect(page.locator(".tet-flower-branch--peach")).toBeVisible();
  await expect(page.locator(".tet-flower-branch--mai")).toBeVisible();
  await page.waitForFunction(() => {
    const el = document.querySelector(".tet-fireworks");
    if (!el) return false;
    const bytes = el
      .getContext("2d")
      .getImageData(0, 0, el.width, el.height).data;
    return bytes.some((alpha, i) => i % 4 === 3 && alpha > 0);
  });
  await page.screenshot({ path: info.outputPath("tet-flowers-fireworks.png") });
  await page.locator(".tet-offer-dialog .modal-close").click();
  await expect(effects).toHaveCount(0);
  await expect(canvas).toHaveCount(0);
});

test("tet effects respect reduced motion and react when the preference changes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page);
  await login(page);
  const canvas = page.locator(".tet-fireworks");
  await expect(canvas).toHaveAttribute("data-running", "false");
  await expect(page.locator(".tet-flower-branch--peach")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(page.locator(".tet-floating-flower").first()).toHaveCSS(
    "display",
    "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(canvas).toHaveAttribute("data-running", "true");
  await page.keyboard.press("Escape");
  await expect(canvas).toHaveCount(0);
});

test("three-hour opt-out survives reloads and expired preferences show the popup again", async ({
  page,
}) => {
  await setup(page);
  await page.goto("/#/info/support");
  await page.locator(".tet-offer-snooze").click();
  await expect(page.locator(".tet-offer-dialog")).toHaveCount(0);
  const until = await page.evaluate(() =>
    Number(localStorage.getItem("pcshop:tet-offer:snooze-until:v1")),
  );
  expect(until).toBeGreaterThan(Date.now() + 10700000);
  await page.reload();
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator(".tet-offer-dialog")).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Number(localStorage.getItem("pcshop:tet-offer:snooze-until:v1")),
    ),
  ).toBe(until);
  await page.evaluate(() =>
    localStorage.setItem(
      "pcshop:tet-offer:snooze-until:v1",
      String(Date.now() - 1),
    ),
  );
  await page.reload();
  await expect(page.locator(".tet-offer-dialog")).toBeVisible();
});

test("three-hour opt-out closes the offer in another tab", async ({
  context,
  page,
}) => {
  await setup(page);
  await page.goto("/#/info/support");
  const other = await context.newPage();
  await other.goto("/#/info/support");
  await expect(other.locator(".tet-offer-dialog")).toBeVisible();
  await page.locator(".tet-offer-snooze").click();
  await expect(other.locator(".tet-offer-dialog")).toHaveCount(0);
});
