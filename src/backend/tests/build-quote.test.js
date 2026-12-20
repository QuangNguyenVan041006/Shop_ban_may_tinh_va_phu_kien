import test from "node:test";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createBuildQuote } from "../services/build-quote-service.js";
import { renderBuildQuotePdf } from "../services/build-quote-pdf.js";
import {
  quoteChanged,
  quoteNote,
  quoteMoney,
} from "../../shared/build-quote.js";
import { selectionSchema } from "../validators/experience.js";
const profiles = {
  cpu: {
    type: "cpu",
    socket: "AM5",
    memoryTypes: ["DDR5"],
    powerW: 100,
    integratedGraphics: true,
    boardSupportCodes: ["BIOS1"],
  },
  mainboard: {
    type: "mainboard",
    socket: "AM5",
    memoryType: "DDR5",
    formFactor: "ATX",
    maxRamModules: 4,
    maxRamGB: 128,
    cpuSupportCodes: ["BIOS1"],
    storageInterfaces: ["M.2_NVME"],
    requiredConnectors: { pcie8: 0, hpwr16: 0, eps8: 1 },
  },
  ram: {
    type: "ram",
    memoryType: "DDR5",
    formFactor: "DIMM",
    modules: 2,
    capacityGB: 32,
    powerW: 10,
  },
  gpu: {
    type: "gpu",
    lengthMm: 250,
    thicknessSlots: 2,
    powerW: 100,
    recommendedPsuW: 500,
    requiredConnectors: { pcie8: 1, hpwr16: 0, eps8: 0 },
  },
  case: {
    type: "case",
    boardFormFactors: ["ATX"],
    maxGpuLengthMm: 350,
    maxGpuSlots: 4,
    psuFormFactors: ["ATX"],
    maxCoolerHeightMm: 170,
    driveInterfaces: ["SATA"],
  },
  psu: {
    type: "psu",
    wattage: 850,
    formFactor: "ATX",
    connectors: { pcie8: 3, hpwr16: 0, eps8: 2 },
  },
  storage: { type: "storage", interface: "M.2_NVME", powerW: 10 },
  cooler: {
    type: "cooler",
    sockets: ["AM5"],
    heightMm: 150,
    maxTdpW: 150,
    powerW: 5,
  },
};
function fixture() {
  const rows = Object.entries(profiles).map(([slot, compatibility], i) => ({
    id: slot,
    kind: "stocked",
    active: true,
    compatibility,
    price: BigInt((i + 1) * 100000),
    name: "Phiên bản tiêu chuẩn",
    images: [],
    balances: [{ onHand: 5, reserved: 0 }],
    product: {
      name: "Linh kiện tiếng Việt: " + slot,
      slug: slot,
      status: "active",
      categoryId: "visible",
      brand: { active: true },
      images: [],
    },
  }));
  const tx = {
    sku: {
      findMany: async ({ where }) =>
        rows.filter((r) => where.id.in.includes(r.id)),
    },
    $queryRaw: async () => [{ id: "visible" }],
  };
  return {
    rows,
    db: { $transaction: async (callback) => callback(tx) },
    selection: Object.fromEntries(rows.map((r) => [r.id, r.id])),
  };
}
test("full and partial quotes reuse current compatibility, prices and quantity-one build lines", async () => {
  const { db, selection } = fixture();
  const full = await createBuildQuote(db, selection);
  assert.equal(full.status, "compatible");
  assert.equal(full.missingSlots.length, 0);
  assert.equal(full.total, 3600000);
  assert.ok(
    full.items.every((i) => i.quantity === 1 && i.lineTotal === i.unitPrice),
  );
  const partial = await createBuildQuote(db, { cpu: "cpu" });
  assert.equal(partial.status, "unknown");
  assert.equal(partial.missingSlots.length, 7);
  assert.equal(partial.total, 100000);
  assert.equal(selectionSchema.safeParse({}).success, false);
});
test("fresh snapshots detect price, name, stock and compatibility changes and reject unavailable records", async () => {
  const { db, rows, selection } = fixture();
  const original = await createBuildQuote(db, selection);
  rows[0].price = 150000n;
  rows[0].name = "Đã đổi tên";
  rows[0].balances[0].onHand = 0;
  const fresh = await createBuildQuote(db, selection);
  assert.equal(fresh.total, 3650000);
  assert.equal(fresh.items[0].availability, "out_of_stock");
  assert.equal(quoteChanged(original, fresh), true);
  rows[0].active = false;
  await assert.rejects(
    createBuildQuote(db, selection),
    (e) => e.code === "BUILD_PART_UNAVAILABLE",
  );
  const failing = {
    $transaction: async () => {
      throw Error("Database offline");
    },
  };
  await assert.rejects(createBuildQuote(failing, selection), /offline/);
});
async function readPdf(bytes) {
  const task = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    isEvalSupported: false,
  });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    assert.ok(Math.abs(viewport.width - 595.28) < 1);
    assert.ok(Math.abs(viewport.height - 841.89) < 1);
    pages.push(
      (await page.getTextContent()).items
        .map((i) => i.str)
        .join(" ")
        .normalize("NFC"),
    );
  }
  await task.destroy();
  return pages;
}
test("A4 PDF embeds Vietnamese text, amounts, unknown warnings and the exact required note", async () => {
  const { db } = fixture(),
    quote = await createBuildQuote(
      db,
      { cpu: "cpu" },
      "Cửa hàng máy tính Hà Nội",
    );
  const bytes = await renderBuildQuotePdf(quote);
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  const text = (await readPdf(bytes)).join(" ");
  assert.ok(text.includes("Báo giá cấu hình PC"));
  assert.ok(text.includes(quote.storeName));
  assert.ok(text.includes(quoteMoney(quote.total)));
  assert.ok(text.includes("Chưa đủ dữ liệu"));
  assert.ok(text.includes("Linh kiện tiếng Việt"));
  for (const word of quoteNote.split(/\s+/))
    assert.ok(text.includes(word), word);
});
test("long quotes flow over multiple A4 pages and retain final totals and warnings", async () => {
  const { db, rows, selection } = fixture();
  for (const row of rows)
    row.product.name =
      "Linh kiện máy tính tiếng Việt có dấu, dung lượng và phiên bản chi tiết. ".repeat(
        8,
      );
  const quote = await createBuildQuote(db, selection),
    pages = await readPdf(await renderBuildQuotePdf(quote));
  assert.ok(pages.length > 1);
  assert.ok(pages.join(" ").includes(quoteMoney(quote.total)));
  assert.ok(pages.at(-1).includes("Báo giá tham khảo."));
});
