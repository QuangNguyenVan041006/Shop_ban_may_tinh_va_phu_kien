import { test, expect } from "./fixtures.js";
import { renderBuildQuotePdf } from "../../src/backend/services/build-quote-pdf.js";
import { quoteNote } from "../../src/shared/build-quote.js";
const slots = [
  "cpu",
  "mainboard",
  "ram",
  "gpu",
  "case",
  "psu",
  "storage",
  "cooler",
];
const ids = Object.fromEntries(
  slots.map((slot, i) => [slot, `00000000-0000-4000-8000-00000000000${i}`]),
);
async function setup(page) {
  const state = {
    delta: 0,
    previewFail: false,
    pdfFail: false,
    previewCalls: 0,
    pdfCalls: 0,
  };
  function quote(selection) {
    const items = Object.entries(selection).map(([slot, skuId]) => ({
      slot,
      skuId,
      name: "Linh kiện tiếng Việt " + slot,
      quantity: 1,
      unitPrice: 1000000 + (slot === "cpu" ? state.delta : 0),
      lineTotal: 1000000 + (slot === "cpu" ? state.delta : 0),
      availability: "in_stock",
      availableQuantity: 10,
    }));
    const full = items.length === 8;
    return {
      storeName: "PC & Phụ kiện",
      title: "Báo giá cấu hình PC",
      generatedAt: new Date().toISOString(),
      items,
      total: items.reduce((s, i) => s + i.lineTotal, 0),
      status: full ? "compatible" : "unknown",
      checks: full
        ? []
        : [
            {
              code: "missing_ram",
              status: "unknown",
              reason: "Chưa chọn RAM.",
            },
          ],
      missingSlots: slots.filter((slot) => !selection[slot]),
      disclaimer: "Cần kiểm tra BIOS và thông số thực tế trước khi lắp.",
      note: quoteNote,
    };
  }
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    if (path === "/auth/me")
      return route.fulfill({
        status: 401,
        json: { error: { message: "Login required" } },
      });
    if (path === "/auth/csrf")
      return route.fulfill({ json: { data: { csrfToken: "quote-test" } } });
    if (path.startsWith("/builds/shared/"))
      return route.fulfill({ json: { data: { selection: ids } } });
    if (path === "/builds/options")
      return route.fulfill({
        json: {
          data: [
            {
              id: ids.cpu,
              name: "Linh kiện tiếng Việt cpu",
              price: 1000000,
              compatibility: { type: "cpu" },
              maxPurchasableQuantity: 10,
            },
          ],
          meta: { page: 1, total: 1, totalPages: 1 },
        },
      });
    if (path === "/builds/validate") {
      const data = quote(route.request().postDataJSON().selection);
      return route.fulfill({
        json: {
          data: {
            ...data,
            canAdd: true,
            items: data.items.map((i) => ({
              ...i,
              price: i.unitPrice,
              maxPurchasableQuantity: i.availableQuantity,
            })),
          },
        },
      });
    }
    if (path === "/builds/quote" || path === "/builds/quote/pdf") {
      const pdf = path.endsWith("/pdf");
      if (pdf) state.pdfCalls++;
      else state.previewCalls++;
      if (pdf ? state.pdfFail : state.previewFail)
        return route.fulfill({
          status: 503,
          json: { error: { message: "Dịch vụ đang tạm gián đoạn." } },
        });
      const data = quote(route.request().postDataJSON().selection);
      return route.fulfill({
        json: {
          data: pdf
            ? {
                quote: data,
                pdfBase64: (await renderBuildQuotePdf(data)).toString("base64"),
                filename: "bao-gia-cau-hinh-pc.pdf",
              }
            : data,
        },
      });
    }
    return route.fulfill({ json: { data: [] } });
  });
  return state;
}
async function selectCpu(page) {
  await page.getByRole("button", { name: "Chọn CPU", exact: true }).click();
  await page.getByRole("button", { name: "Chọn", exact: true }).click();
  await expect(page.locator(".build-total strong")).toHaveText("1.000.000 VNĐ");
}
test("guest sees empty-selection feedback and can preview/download a partial quote", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/build");
  await page
    .getByRole("button", { name: "Xuất báo giá PDF", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("chọn ít nhất");
  expect(state.previewCalls).toBe(0);
  await selectCpu(page);
  await page
    .getByRole("button", { name: "Xuất báo giá PDF", exact: true })
    .click();
  await expect(page.locator(".quote-total strong")).toHaveText("1.000.000 VNĐ");
  await expect(page.locator(".quote-compatibility")).toContainText(
    "Chưa đủ dữ liệu",
  );
  await expect(page.locator(".quote-note")).toHaveText(quoteNote);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Tải PDF", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("bao-gia-cau-hinh-pc.pdf");
  expect(await download.failure()).toBeNull();
  expect(state.pdfCalls).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("full quote includes eight lines; a price change updates preview and requires review before downloading", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/build?share=full");
  await expect(page.locator(".build-total strong")).toHaveText("8.000.000 VNĐ");
  await page
    .getByRole("button", { name: "Xuất báo giá PDF", exact: true })
    .click();
  await expect(page.locator(".quote-paper tbody tr")).toHaveCount(8);
  state.delta = 500000;
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.getByRole("button", { name: "Tải PDF", exact: true }).click();
  await expect(page.locator(".quote-total strong")).toHaveText("8.500.000 VNĐ");
  await expect(page.locator(".quote-update")).toContainText("đã thay đổi");
  expect(downloads).toBe(0);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Tải PDF", exact: true }).click(),
  ]);
  expect(await download.failure()).toBeNull();
  expect(state.pdfCalls).toBe(2);
});
test("preview and download failures are explicit and retry fetches fresh data", async ({
  page,
}) => {
  const state = await setup(page);
  await page.goto("/#/build");
  await selectCpu(page);
  state.previewFail = true;
  await page
    .getByRole("button", { name: "Xuất báo giá PDF", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Không lấy được dữ liệu mới",
  );
  await expect(
    page.getByRole("button", { name: "Tải PDF", exact: true }),
  ).toBeDisabled();
  state.previewFail = false;
  state.delta = 200000;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.locator(".quote-total strong")).toHaveText("1.200.000 VNĐ");
  await expect(page.getByRole("dialog")).toContainText(
    "Thông tin hoặc giá linh kiện đã thay đổi",
  );
  state.pdfFail = true;
  await page.getByRole("button", { name: "Tải PDF", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Không tải được báo giá mới nhất",
  );
  state.pdfFail = false;
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Tải PDF", exact: true }).click(),
  ]);
  expect(await download.failure()).toBeNull();
});
