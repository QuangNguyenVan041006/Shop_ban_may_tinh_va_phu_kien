import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { assessUpgrade } from "../services/upgrade-compatibility.js";
import { upgradeAdvice } from "../services/upgrade-advice-service.js";
import { upgradeQuery } from "../validators/upgrade-advice.js";
import { upgradeAdviceRoutes } from "../routes/upgrade-advice.js";
import { customerAccess } from "../middlewares/customer-access.js";
const board = {
  type: "mainboard",
  memoryType: "DDR4",
  maxRamModules: 4,
  maxRamGB: 128,
  storageInterfaces: ["SATA", "M.2_NVME"],
};
const ram = {
  type: "ram",
  memoryType: "DDR4",
  formFactor: "DIMM",
  modules: 2,
  capacityGB: 32,
};
const input = {
  kind: "ram",
  currentMemoryType: "DDR4",
  currentRamGB: 16,
  usedSlots: 1,
};
test("RAM reuses DDR/form checks and includes old RAM in slot and capacity limits", () => {
  assert.equal(assessUpgrade(board, ram, input).status, "compatible");
  assert.equal(
    assessUpgrade(board, { ...ram, memoryType: "DDR5" }, input).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, { ...ram, formFactor: "SODIMM" }, input).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, ram, { ...input, currentRamGB: 120 }).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, ram, { ...input, usedSlots: 3 }).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, ram, { ...input, currentMemoryType: "DDR3" }).status,
    "incompatible",
  );
});
test("missing RAM data is specific, not a compatibility pass; hard known limits still reject", () => {
  const result = assessUpgrade(null, { type: "ram" }, { kind: "ram" });
  assert.equal(result.status, "unknown");
  assert.ok(result.missing.some((s) => s.includes("mainboard")));
  assert.ok(result.missing.some((s) => s.includes("dung lượng")));
  assert.equal(
    assessUpgrade(board, { ...ram, capacityGB: 256 }, { kind: "ram" }).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, ram, {
      ...input,
      usedSlots: 0,
      currentRamGB: 0,
      currentMemoryType: undefined,
    }).status,
    "compatible",
  );
});
test("SSD requires verified SSD type, supported interface and a confirmed matching free port", () => {
  const disk = { type: "storage", deviceType: "SSD", interface: "M.2_NVME" },
    q = { kind: "ssd", storageInterface: "M2_NVME", freePort: "yes" };
  assert.equal(assessUpgrade(board, disk, q).status, "compatible");
  assert.equal(
    assessUpgrade(board, disk, { ...q, storageInterface: "M2_SATA" }).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, disk, { ...q, freePort: "no" }).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, disk, { ...q, freePort: undefined }).status,
    "unknown",
  );
  assert.equal(
    assessUpgrade(board, { ...disk, deviceType: undefined }, q).status,
    "unknown",
  );
  assert.equal(
    assessUpgrade({ ...board, storageInterfaces: ["SATA"] }, disk, q).status,
    "incompatible",
  );
  assert.equal(
    assessUpgrade(board, { ...disk, deviceType: "HDD" }, q).status,
    "incompatible",
  );
});
test("input accepts unknown values but rejects contradictory, negative and malformed data", () => {
  assert.equal(upgradeQuery.safeParse({ kind: "ram" }).success, true);
  for (const q of [
    { kind: "ram", currentRamGB: 16, usedSlots: 0 },
    { kind: "ram", currentRamGB: 0, usedSlots: 1 },
    { kind: "ram", usedSlots: -1 },
    { kind: "ssd", storageInterface: "M2" },
    { kind: "ram", minPrice: 2, maxPrice: 1 },
    { kind: "ram", currentRamGB: "16GB" },
  ])
    assert.equal(upgradeQuery.safeParse(q).success, false);
});
function fixture() {
  const categories = [
    { id: "ram", slug: "ram", parentId: null },
    { id: "ssd", slug: "o-cung-ssd-hdd", parentId: null },
    { id: "board", slug: "mainboard", parentId: null },
  ];
  const make = (id, changes = {}) => ({
    id,
    kind: "stocked",
    active: true,
    price: 1000000n,
    warrantyMonths: 12,
    compatibility: ram,
    images: [],
    balances: [{ onHand: 5, reserved: 0 }],
    product: {
      id: "p-" + id,
      name: "RAM " + id,
      slug: id,
      status: "active",
      brand: { active: true },
      categoryId: "ram",
      images: [],
    },
    ...changes,
  });
  const motherboard = make("board", {
    compatibility: board,
    balances: [{ onHand: 0, reserved: 0 }],
  });
  const rows = [
    make("good"),
    make("sold-out", { balances: [{ onHand: 0, reserved: 0 }] }),
    make("inactive", { active: false }),
    make("hidden"),
    make("brand-off"),
  ];
  rows[3].product.status = "draft";
  rows[4].product.brand.active = false;
  const tx = {
    $queryRaw: async () => categories.map((c) => ({ id: c.id })),
    category: { findMany: async () => categories },
    sku: {
      findUnique: async () => motherboard,
      findMany: async ({ where }) =>
        rows.filter(
          (s) => s.price >= where.price.gte && s.price <= where.price.lte,
        ),
    },
  };
  return { $transaction: async (fn) => fn(tx) };
}
test("catalog gates exclude hidden/inactive products but preserve explicit sold-out status and reference mainboards", async () => {
  const result = await upgradeAdvice(fixture(), {
    ...input,
    boardSkuId: "board",
    minPrice: 0,
    maxPrice: 2000000,
    page: 1,
  });
  assert.deepEqual(
    result.items.map((i) => i.skuId),
    ["good", "sold-out"],
  );
  assert.equal(result.items[1].availability, "out_of_stock");
  assert.equal(result.meta.outOfStock, 1);
  assert.equal(result.board.skuId, "board");
  const empty = await upgradeAdvice(fixture(), {
    ...input,
    minPrice: 0,
    maxPrice: 1,
    page: 1,
  });
  assert.equal(empty.items.length, 0);
});
test("guest can access advice without shopping privileges", async () => {
  const app = express();
  app.use(customerAccess({}));
  upgradeAdviceRoutes(app, fixture());
  const response = await request(app).get("/upgrade-advice?kind=ram");
  assert.equal(response.status, 200);
  assert.equal(response.body.data.meta.total, 2);
  assert.equal(response.body.data.items[0].status, "unknown");
});
