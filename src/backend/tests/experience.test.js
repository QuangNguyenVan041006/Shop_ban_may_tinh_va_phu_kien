import { test } from "node:test";
import assert from "node:assert/strict";
import { validateCompatibility } from "../services/build-compatibility.js";
import {
  compatibilitySchema,
  selectionSchema,
  bannerInput,
} from "../validators/experience.js";
import { sendResend } from "../services/email-service.js";
export function completeParts() {
  return Object.fromEntries(
    Object.entries({
      cpu: {
        type: "cpu",
        socket: "AM5",
        memoryTypes: ["DDR5"],
        powerW: 120,
        integratedGraphics: true,
        boardSupportCodes: ["RYZEN-7000-BIOS1"],
      },
      mainboard: {
        type: "mainboard",
        socket: "AM5",
        memoryType: "DDR5",
        formFactor: "ATX",
        maxRamModules: 4,
        maxRamGB: 128,
        cpuSupportCodes: ["RYZEN-7000-BIOS1"],
        storageInterfaces: ["M.2_NVME", "SATA"],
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
        lengthMm: 300,
        thicknessSlots: 3,
        powerW: 300,
        recommendedPsuW: 750,
        requiredConnectors: { pcie8: 2, hpwr16: 0, eps8: 0 },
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
        heightMm: 160,
        maxTdpW: 180,
        powerW: 5,
      },
    }).map(([k, compatibility]) => [k, { compatibility }]),
  );
}
test("complete structured parts pass while missing BIOS never passes", () => {
  const p = completeParts();
  assert.equal(validateCompatibility(p).status, "compatible");
  delete p.mainboard.compatibility.cpuSupportCodes;
  assert.equal(validateCompatibility(p).status, "unknown");
});
test("socket, RAM, case, cooling and connectors report independent conflicts", () => {
  const p = completeParts();
  p.cpu.compatibility.socket = "LGA1700";
  p.ram.compatibility.memoryType = "DDR4";
  p.case.compatibility.maxGpuLengthMm = 250;
  p.cooler.compatibility.heightMm = 190;
  p.psu.compatibility.connectors.pcie8 = 1;
  const r = validateCompatibility(p);
  assert.equal(r.status, "incompatible");
  for (const code of [
    "cpu_socket",
    "ram_standard",
    "gpu_case",
    "cooler_case",
    "power_connectors",
  ])
    assert.equal(r.checks.find((c) => c.code === code).status, "incompatible");
});
test("PSU includes reserve, GPU recommendation and all consumers", () => {
  const p = completeParts();
  p.psu.compatibility.wattage = 650;
  assert.equal(
    validateCompatibility(p).checks.find((c) => c.code === "power_budget")
      .status,
    "incompatible",
  );
  delete p.ram.compatibility.powerW;
  assert.equal(
    validateCompatibility(p).checks.find((c) => c.code === "power_budget")
      .status,
    "unknown",
  );
});
test("integrated graphics required without discrete GPU and incomplete build stays unknown", () => {
  const p = completeParts();
  delete p.gpu;
  assert.equal(validateCompatibility(p).status, "compatible");
  p.cpu.compatibility.integratedGraphics = false;
  assert.equal(validateCompatibility(p).status, "incompatible");
  assert.equal(validateCompatibility({}).status, "unknown");
});
test("strict structured profiles reject arbitrary fields and impossible connector counts", () => {
  assert.equal(
    compatibilitySchema.safeParse({
      type: "cpu",
      socket: "AM5",
      nameGuess: "AMD",
    }).success,
    false,
  );
  assert.equal(
    compatibilitySchema.safeParse({
      type: "psu",
      connectors: { pcie8: 99, hpwr16: 0, eps8: 0 },
    }).success,
    false,
  );
  assert.equal(
    compatibilitySchema.safeParse({ type: "ram", capacityGB: 0 }).success,
    false,
  );
  assert.equal(selectionSchema.safeParse({}).success, false);
});
test("Resend uses fixed origin, immutable idempotency key and never follows redirects", async () => {
  let args;
  const id = await sendResend(
    { apiKey: "test-secret" },
    "event-123",
    {
      from: "shop@example.test",
      to: ["customer@example.test"],
      subject: "test",
      text: "body",
    },
    async (...v) => {
      args = v;
      return { ok: true, json: async () => ({ id: "provider-1" }) };
    },
  );
  assert.equal(id, "provider-1");
  assert.equal(args[0], "https://api.resend.com/emails");
  assert.equal(args[1].redirect, "error");
  assert.equal(args[1].headers["Idempotency-Key"], "pcshop-email/event-123");
});
test("Resend errors do not disclose API key or provider response", async () => {
  await assert.rejects(
    () =>
      sendResend({ apiKey: "sensitive" }, "id", {}, async () => ({
        ok: false,
        status: 403,
        json: async () => ({ message: "sensitive" }),
      })),
    (e) => e.code === "EMAIL_PROVIDER_403" && !e.message.includes("sensitive"),
  );
  await assert.rejects(
    () =>
      sendResend({ apiKey: "sensitive" }, "id", {}, async () => {
        throw Error("sensitive");
      }),
    (e) => e.code === "EMAIL_NETWORK_ERROR" && !e.message.includes("sensitive"),
  );
});
