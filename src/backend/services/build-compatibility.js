import { slots } from "../validators/experience.js";
// Rules compare explicit manufacturer data only. Missing fields never count as a pass.
export function validateCompatibility(parts) {
  const names = {
    cpu: "CPU",
    mainboard: "mainboard",
    ram: "RAM",
    gpu: "VGA",
    case: "vỏ case",
    psu: "nguồn",
    storage: "ổ cứng",
    cooler: "tản nhiệt",
  };
  const rules = {
    cpu_socket: "socket CPU và mainboard",
    cpu_bios_support: "hỗ trợ CPU và phiên bản BIOS",
    ram_standard: "chuẩn RAM",
    ram_form: "dạng thanh RAM",
    ram_capacity: "số khe và dung lượng RAM",
    cpu_ram: "chuẩn RAM được CPU hỗ trợ",
    board_case: "kích thước mainboard và case",
    psu_case: "chuẩn nguồn và case",
    gpu_case: "kích thước VGA và case",
    integrated_graphics: "đồ họa tích hợp của CPU",
    cooler_socket: "socket của tản nhiệt",
    cooler_capacity: "công suất tản nhiệt",
    cooler_case: "chiều cao tản và case",
    storage_board: "giao tiếp ổ cứng và mainboard",
    storage_case: "vị trí ổ SATA trong case",
    power_budget: "công suất nguồn và linh kiện",
    power_connectors: "số đầu cấp điện của nguồn và linh kiện",
  };
  const checks = [],
    p = Object.fromEntries(
      slots.map((slot) => [slot, parts[slot]?.compatibility || {}]),
    );
  const check = (code, fields, test, ok, fail) => {
    const complete = fields.every((v) => v !== undefined && v !== null);
    checks.push({
      code,
      status: !complete ? "unknown" : test() ? "compatible" : "incompatible",
      reason: !complete
        ? "Chưa đủ thông số để kiểm tra " + (rules[code] || code) + "."
        : test()
          ? ok
          : fail,
    });
  };
  const eq = (a, b) =>
    String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
  const has = (list, item) => list.some((v) => eq(v, item));
  for (const slot of slots.filter((s) => s !== "gpu"))
    if (!parts[slot])
      checks.push({
        code: "missing_" + slot,
        status: "unknown",
        reason: "Chưa chọn " + names[slot] + ".",
      });
  if (parts.cpu && parts.mainboard) {
    check(
      "cpu_socket",
      [p.cpu.socket, p.mainboard.socket],
      () => eq(p.cpu.socket, p.mainboard.socket),
      "Socket CPU và mainboard khớp.",
      "Socket CPU và mainboard khác nhau.",
    );
    check(
      "cpu_bios_support",
      [p.cpu.boardSupportCodes, p.mainboard.cpuSupportCodes],
      () =>
        p.cpu.boardSupportCodes.some((c) =>
          has(p.mainboard.cpuSupportCodes, c),
        ),
      "Mã hỗ trợ CPU/BIOS đã khớp.",
      "Mainboard chưa có mã BIOS hỗ trợ CPU này.",
    );
  }
  if (parts.ram && parts.mainboard) {
    check(
      "ram_standard",
      [p.ram.memoryType, p.mainboard.memoryType],
      () => eq(p.ram.memoryType, p.mainboard.memoryType),
      "Chuẩn RAM khớp.",
      "Chuẩn RAM không khớp.",
    );
    check(
      "ram_form",
      [p.ram.formFactor],
      () => p.ram.formFactor === "DIMM",
      "RAM DIMM cho máy tính để bàn.",
      "RAM SODIMM không dùng cho cấu hình desktop này.",
    );
    check(
      "ram_capacity",
      [
        p.ram.modules,
        p.ram.capacityGB,
        p.mainboard.maxRamModules,
        p.mainboard.maxRamGB,
      ],
      () =>
        p.ram.modules <= p.mainboard.maxRamModules &&
        p.ram.capacityGB <= p.mainboard.maxRamGB,
      "Số thanh và tổng dung lượng RAM nằm trong giới hạn.",
      "RAM vượt số khe hoặc dung lượng mainboard.",
    );
  }
  if (parts.cpu && parts.ram)
    check(
      "cpu_ram",
      [p.cpu.memoryTypes, p.ram.memoryType],
      () => has(p.cpu.memoryTypes, p.ram.memoryType),
      "CPU hỗ trợ chuẩn RAM.",
      "CPU không hỗ trợ chuẩn RAM này.",
    );
  if (parts.mainboard && parts.case)
    check(
      "board_case",
      [p.mainboard.formFactor, p.case.boardFormFactors],
      () => has(p.case.boardFormFactors, p.mainboard.formFactor),
      "Case hỗ trợ kích thước mainboard.",
      "Mainboard không vừa case.",
    );
  if (parts.psu && parts.case)
    check(
      "psu_case",
      [p.psu.formFactor, p.case.psuFormFactors],
      () => has(p.case.psuFormFactors, p.psu.formFactor),
      "Case hỗ trợ chuẩn nguồn.",
      "Chuẩn nguồn không vừa case.",
    );
  if (parts.gpu && parts.case)
    check(
      "gpu_case",
      [
        p.gpu.lengthMm,
        p.gpu.thicknessSlots,
        p.case.maxGpuLengthMm,
        p.case.maxGpuSlots,
      ],
      () =>
        p.gpu.lengthMm <= p.case.maxGpuLengthMm &&
        p.gpu.thicknessSlots <= p.case.maxGpuSlots,
      "VGA nằm trong giới hạn case.",
      "VGA vượt chiều dài hoặc số slot case.",
    );
  if (!parts.gpu)
    check(
      "integrated_graphics",
      [p.cpu.integratedGraphics],
      () => p.cpu.integratedGraphics === true,
      "CPU có đồ họa tích hợp.",
      "CPU không có đồ họa tích hợp; cần VGA.",
    );
  if (parts.cooler && parts.cpu) {
    check(
      "cooler_socket",
      [p.cooler.sockets, p.cpu.socket],
      () => has(p.cooler.sockets, p.cpu.socket),
      "Tản hỗ trợ socket CPU.",
      "Tản không hỗ trợ socket CPU.",
    );
    check(
      "cooler_capacity",
      [p.cooler.maxTdpW, p.cpu.powerW],
      () => p.cooler.maxTdpW >= p.cpu.powerW,
      "Tản đáp ứng công suất CPU đã khai báo.",
      "Tản không đủ công suất khai báo.",
    );
  }
  if (parts.cooler && parts.case)
    check(
      "cooler_case",
      [p.cooler.heightMm, p.case.maxCoolerHeightMm],
      () => p.cooler.heightMm <= p.case.maxCoolerHeightMm,
      "Chiều cao tản vừa case.",
      "Tản vượt chiều cao case.",
    );
  if (parts.storage && parts.mainboard)
    check(
      "storage_board",
      [p.storage.interface, p.mainboard.storageInterfaces],
      () => has(p.mainboard.storageInterfaces, p.storage.interface),
      "Mainboard hỗ trợ giao tiếp ổ cứng.",
      "Mainboard không hỗ trợ giao tiếp ổ cứng.",
    );
  if (parts.storage && parts.case && eq(p.storage.interface, "SATA"))
    check(
      "storage_case",
      [p.case.driveInterfaces],
      () => has(p.case.driveInterfaces, "SATA"),
      "Case có vị trí ổ SATA.",
      "Case chưa hỗ trợ vị trí ổ SATA.",
    );
  if (parts.psu) {
    const consumers = [
      "cpu",
      "ram",
      "storage",
      "cooler",
      ...(parts.gpu ? ["gpu"] : []),
    ];
    const watts = consumers.reduce((s, k) => s + (p[k]?.powerW || 0), 75);
    check(
      "power_budget",
      [p.psu.wattage, ...consumers.map((k) => p[k]?.powerW)],
      () =>
        p.psu.wattage >= Math.ceil(watts * 1.25) &&
        p.psu.wattage >= (p.gpu?.recommendedPsuW || 0),
      "Nguồn đủ tải theo số liệu khai báo và dự phòng 25%.",
      "Nguồn không đủ tải/dự phòng hoặc thấp hơn khuyến nghị VGA.",
    );
    const needs = [
      ...(parts.mainboard ? [p.mainboard.requiredConnectors] : []),
      ...(parts.gpu ? [p.gpu.requiredConnectors] : []),
    ];
    check(
      "power_connectors",
      [p.psu.connectors, ...needs],
      () =>
        ["pcie8", "hpwr16", "eps8"].every(
          (k) =>
            (p.psu.connectors[k] || 0) >=
            needs.reduce((s, n) => s + (n[k] || 0), 0),
        ),
      "Nguồn có đủ đầu cấp điện.",
      "Nguồn thiếu đầu cấp điện; không tự giả định có adapter.",
    );
  }
  return {
    status: checks.some((c) => c.status === "incompatible")
      ? "incompatible"
      : checks.some((c) => c.status === "unknown")
        ? "unknown"
        : "compatible",
    checks,
    disclaimer:
      "Kết quả theo thông số đã khai báo; cần kiểm tra BIOS, QVL RAM và khoảng trống thực tế trước khi lắp.",
  };
}
