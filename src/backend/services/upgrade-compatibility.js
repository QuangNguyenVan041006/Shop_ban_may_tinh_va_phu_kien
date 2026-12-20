import { validateCompatibility } from "./build-compatibility.js";
import { interfaceCodes } from "../../shared/upgrade-advice.js";
const equal = (a, b) =>
  String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
const positive = (value) =>
  Number.isInteger(value) && value > 0 ? value : undefined;
export function assessUpgrade(boardProfile, candidateProfile, input) {
  const board = boardProfile?.type === "mainboard" ? boardProfile : {};
  const type = input.kind === "ram" ? "ram" : "storage",
    candidate = candidateProfile?.type === type ? candidateProfile : {};
  const checks = [];
  function check(code, complete, pass, ok, fail, missing) {
    checks.push({
      code,
      status: !complete ? "unknown" : pass ? "compatible" : "incompatible",
      reason: !complete ? missing : pass ? ok : fail,
    });
  }
  check(
    "board",
    !!boardProfile?.type,
    boardProfile?.type === "mainboard",
    "Đã chọn mainboard từ catalog.",
    "SKU được chọn không phải mainboard.",
    "Chưa chọn mainboard hoặc chưa có hồ sơ mainboard đã xác minh.",
  );
  const existing = validateCompatibility({
    mainboard: { compatibility: board },
    [type]: { compatibility: candidate },
  }).checks;
  checks.push(
    ...existing.filter((c) =>
      (input.kind === "ram"
        ? ["ram_standard", "ram_form"]
        : ["storage_board"]
      ).includes(c.code),
    ),
  );
  if (input.kind === "ram") {
    const maxSlots = positive(board.maxRamModules),
      maxGB = positive(board.maxRamGB),
      modules = positive(candidate.modules),
      capacity = positive(candidate.capacityGB);
    const noOldRam = input.currentRamGB === 0 && input.usedSlots === 0;
    check(
      "current_ddr",
      noOldRam || !!(input.currentMemoryType && candidate.memoryType),
      noOldRam || equal(input.currentMemoryType, candidate.memoryType),
      noOldRam
        ? "Bạn khai báo máy chưa có RAM cũ."
        : "RAM mới cùng chuẩn DDR với RAM đang dùng.",
      "RAM mới khác chuẩn DDR của RAM đang dùng.",
      "Chưa biết chuẩn DDR của RAM hiện tại hoặc RAM mới.",
    );
    if (input.currentMemoryType && board.memoryType)
      check(
        "current_board_ddr",
        true,
        equal(input.currentMemoryType, board.memoryType),
        "Chuẩn RAM bạn khai báo khớp mainboard.",
        "Chuẩn RAM đang dùng bạn khai báo khác hồ sơ mainboard; cần kiểm tra lại tên mainboard/RAM.",
      );
    const slotImpossible = !!(maxSlots && modules && modules > maxSlots),
      capacityImpossible = !!(maxGB && capacity && capacity > maxGB);
    check(
      "slots",
      slotImpossible ||
        !!(maxSlots && modules && input.usedSlots !== undefined),
      !slotImpossible && input.usedSlots + modules <= maxSlots,
      "Số khe đang dùng + số thanh RAM mới không vượt số khe mainboard.",
      "Không đủ khe RAM trống để lắp thêm bộ RAM này.",
      "Thiếu số khe RAM tối đa của mainboard, số thanh của bộ RAM mới hoặc số khe đang dùng.",
    );
    check(
      "capacity",
      capacityImpossible ||
        !!(maxGB && capacity && input.currentRamGB !== undefined),
      !capacityImpossible && input.currentRamGB + capacity <= maxGB,
      "Tổng RAM hiện tại và bộ RAM mới nằm trong giới hạn mainboard.",
      "Tổng dung lượng RAM sau khi lắp thêm vượt giới hạn mainboard.",
      "Thiếu dung lượng RAM tối đa của mainboard, dung lượng bộ RAM mới hoặc RAM hiện tại.",
    );
  } else {
    check(
      "ssd_type",
      !!candidate.deviceType,
      candidate.deviceType === "SSD",
      "Hồ sơ xác nhận đây là SSD.",
      "Đây là HDD, không thuộc nâng cấp SSD.",
      "Chưa xác minh loại ổ SSD/HDD trong hồ sơ linh kiện.",
    );
    const knownInterface = Object.values(interfaceCodes).some((value) =>
      equal(value, candidate.interface),
    );
    check(
      "connector",
      !!input.storageInterface && knownInterface,
      equal(interfaceCodes[input.storageInterface], candidate.interface),
      "Giao tiếp SSD khớp loại khe/cổng bạn chọn.",
      "Giao tiếp SSD khác loại khe/cổng bạn chọn.",
      "Chưa biết loại khe/cổng định sử dụng hoặc giao tiếp SSD chưa rõ.",
    );
    check(
      "free_port",
      input.freePort !== undefined,
      input.freePort === "yes",
      "Bạn xác nhận có khe/cổng trống; cần đối chiếu đúng khe/cổng đã chọn.",
      "Bạn khai báo không còn khe/cổng lưu trữ trống để lắp thêm.",
      "Bạn chưa xác nhận khe/cổng lưu trữ còn trống.",
    );
  }
  const status = checks.some((c) => c.status === "incompatible")
    ? "incompatible"
    : checks.some((c) => c.status === "unknown")
      ? "unknown"
      : "compatible";
  return {
    status,
    checks,
    missing: checks.filter((c) => c.status === "unknown").map((c) => c.reason),
    limits:
      input.kind === "ram"
        ? "Phạm vi: lắp thêm RAM cho desktop, giữ nguyên RAM cũ. Chưa xác nhận CPU, BIOS/QVL, điện áp, xung và độ ổn định khi trộn RAM."
        : "Phạm vi: lắp thêm SSD. Cần kiểm tra chiều dài/key M.2, chia sẻ làn/cổng, vị trí lắp, cáp và nguồn SATA; không tự giả định có adapter.",
  };
}
