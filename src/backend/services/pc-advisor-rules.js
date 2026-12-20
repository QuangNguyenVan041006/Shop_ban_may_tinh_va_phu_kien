// Store filtering rules, not performance benchmarks or software certifications.
export const pcNeeds = {
  office: { label: "Học tập – văn phòng", cores: 2, ramGB: 8, ssdGB: 128 },
  programming: { label: "Lập trình", cores: 4, ramGB: 16, ssdGB: 256 },
  gaming: { label: "Chơi game", cores: 6, ramGB: 16, ssdGB: 512, gpuGB: 6 },
  design: {
    label: "Thiết kế đồ họa",
    cores: 6,
    ramGB: 16,
    ssdGB: 512,
    gpuGB: 4,
  },
  video: { label: "Dựng video", cores: 8, ramGB: 32, ssdGB: 1000, gpuGB: 8 },
};
const normalized = (value) =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase();
function capacity(text) {
  if (/-\s*\d+(?:[.,]\d+)?\s*(?:TB|GB)\b/i.test(text)) return null;
  const values = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(TB|GB)\b/gi)].map(
    (m) =>
      Number(m[1].replace(",", ".")) * (m[2].toUpperCase() === "TB" ? 1000 : 1),
  );
  return values.length === 1 ? values[0] : null;
}
export function pcFacts(specifications = []) {
  const rows = specifications
    .filter((s) => typeof s.value === "string" || typeof s.value === "number")
    .map((s) => ({
      key:
        normalized(s.definition?.code || s.code || "") +
        " " +
        normalized(s.definition?.label || s.label || ""),
      text:
        String(s.value) +
        (s.unit || s.definition?.unit
          ? " " + (s.unit || s.definition?.unit)
          : ""),
    }));
  const select = (pattern, contentPattern) =>
    rows.filter(
      (s) =>
        pattern.test(s.key) || (contentPattern && contentPattern.test(s.text)),
    );
  // Accept one unambiguous declared component; never read the product/SKU name.
  const single = (rows) => (rows.length === 1 ? rows[0].text : null);
  const cpu = single(select(/(?:^|[_\s])cpu(?:$|[_\s])|bo xu ly/));
  const ram = single(select(/(?:^|[_\s])ram(?:$|[_\s])|bo nho ram/));
  const storage = single(select(/o[_\s]cung|storage|ssd/, /^SSD\b/i));
  const gpu = single(
    select(/(?:^|[_\s])(?:gpu|vga)(?:$|[_\s])|card do hoa|card man hinh/),
  );
  const coreMatches = cpu
    ? [...cpu.matchAll(/\b(\d+)\s*(?:nhân|cores?)\b/giu)]
    : [];
  const cores =
    coreMatches.length === 1 && !/-\s*\d+\s*(?:nhân|cores?)\b/iu.test(cpu)
      ? coreMatches[0]
      : null;
  return {
    cpu,
    ram,
    storage,
    gpu,
    cores: cores ? Number(cores[1]) : null,
    ramGB: ram ? capacity(ram) : null,
    ssdGB: storage && /\bSSD\b/i.test(storage) ? capacity(storage) : null,
    gpuGB:
      gpu &&
      /\b(?:RTX|GTX|GeForce|Quadro)\b|\bRadeon\s+(?:RX|PRO)\b|\bArc\s+[AB]\d{3}\b|card rời/iu.test(
        gpu,
      ) &&
      !/shared|chia sẻ|tích hợp|integrated/iu.test(gpu)
        ? capacity(gpu)
        : null,
  };
}
export function assessPc(specifications, purpose) {
  const rule = pcNeeds[purpose],
    facts = pcFacts(specifications);
  if (!rule) throw Error("Unknown PC purpose");
  const missing = [],
    failed = [],
    reasons = [];
  const checks = [
    ["CPU", facts.cores, rule.cores, "nhân"],
    ["RAM", facts.ramGB, rule.ramGB, "GB"],
    ["SSD", facts.ssdGB, rule.ssdGB, "GB"],
  ];
  if (rule.gpuGB) checks.push(["VRAM GPU", facts.gpuGB, rule.gpuGB, "GB"]);
  for (const [label, value, minimum, unit] of checks) {
    if (value === null || !Number.isFinite(value) || value <= 0)
      missing.push(label);
    else if (value < minimum) failed.push(label);
    else
      reasons.push(
        `${label} ${value} ${unit} (ngưỡng lọc: ${minimum} ${unit}).`,
      );
  }
  return {
    status: failed.length
      ? "below_requirements"
      : missing.length
        ? "insufficient_data"
        : "matched",
    missing,
    failed,
    reasons,
    facts,
  };
}
