import React, { useState } from "react";
import { request } from "../../services/http.js";
import { Button } from "../common/Button.jsx";
import { FormField } from "../common/FormField.jsx";
const fields = {
  cpu: [
    ["socket", "Socket"],
    ["memoryTypes", "Chuẩn RAM hỗ trợ", "list"],
    ["powerW", "Công suất tối đa CPU (W)", "number"],
    ["integratedGraphics", "Có đồ họa tích hợp", "boolean"],
    ["boardSupportCodes", "Mã CPU/BIOS hỗ trợ", "list"],
  ],
  mainboard: [
    ["socket", "Socket"],
    ["memoryType", "Chuẩn RAM"],
    ["formFactor", "Kích thước mainboard"],
    ["maxRamModules", "Số khe RAM", "number"],
    ["maxRamGB", "RAM tối đa (GB)", "number"],
    ["cpuSupportCodes", "Mã CPU/BIOS đã xác minh", "list"],
    ["storageInterfaces", "Giao tiếp ổ cứng", "list"],
  ],
  ram: [
    ["memoryType", "Chuẩn RAM"],
    ["formFactor", "Dạng RAM (DIMM/SODIMM)"],
    ["modules", "Số thanh trong bộ", "number"],
    ["capacityGB", "Tổng dung lượng bộ (GB)", "number"],
    ["powerW", "Công suất bộ RAM (W)", "number"],
  ],
  gpu: [
    ["lengthMm", "Chiều dài (mm)", "number"],
    ["thicknessSlots", "Số slot chiếm dụng", "number"],
    ["powerW", "Công suất tối đa (W)", "number"],
    ["recommendedPsuW", "Nguồn tối thiểu khuyến nghị (W)", "number"],
  ],
  case: [
    ["boardFormFactors", "Kích thước mainboard hỗ trợ", "list"],
    ["maxGpuLengthMm", "Chiều dài VGA tối đa (mm)", "number"],
    ["maxGpuSlots", "Số slot VGA tối đa", "number"],
    ["psuFormFactors", "Chuẩn nguồn hỗ trợ", "list"],
    ["maxCoolerHeightMm", "Chiều cao tản tối đa (mm)", "number"],
    ["driveInterfaces", "Vị trí ổ cứng (SATA)", "list"],
  ],
  psu: [
    ["wattage", "Công suất nguồn (W)", "number"],
    ["formFactor", "Chuẩn nguồn"],
  ],
  storage: [
    ["interface", "Giao tiếp (SATA/M.2_NVME…)"],
    ["powerW", "Công suất (W)", "number"],
  ],
  cooler: [
    ["sockets", "Socket hỗ trợ", "list"],
    ["heightMm", "Chiều cao (mm)", "number"],
    ["maxTdpW", "Công suất tản tối đa (W)", "number"],
    ["powerW", "Điện quạt/bơm (W)", "number"],
  ],
};
export function CompatibilityEditor({ sku, onSaved }) {
  const [type, T] = useState(sku.compatibility?.type || ""),
    [values, V] = useState(sku.compatibility || {}),
    [why, W] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const change = (key, value) => V((c) => ({ ...c, [key]: value }));
  async function save(e) {
    e.preventDefault();
    B(true);
    E("");
    try {
      const compatibility = type ? { type } : null;
      if (type)
        for (const [key, , kind] of fields[type]) {
          const value = values[key];
          if (value !== undefined && value !== "")
            compatibility[key] =
              kind === "number"
                ? Number(value)
                : kind === "list"
                  ? Array.isArray(value)
                    ? value
                    : String(value)
                        .split(",")
                        .map((v) => v.trim())
                        .filter(Boolean)
                  : kind === "boolean"
                    ? value === "true" || value === true
                    : value;
        }
      if (["mainboard", "gpu", "psu"].includes(type)) {
        const key = type === "psu" ? "connectors" : "requiredConnectors";
        const valuesFor = ["pcie8", "hpwr16", "eps8"].map(
          (k) => values[key]?.[k],
        );
        if (valuesFor.some((v) => v !== undefined && v !== "")) {
          if (valuesFor.some((v) => v === undefined || v === ""))
            throw Error("Nhập đủ cả 3 số đầu cấp điện; nhập 0 nếu không có.");
          compatibility[key] = Object.fromEntries(
            ["pcie8", "hpwr16", "eps8"].map((k) => [k, Number(values[key][k])]),
          );
        }
      }
      await request("/admin/skus/" + sku.id + "/compatibility", {
        method: "PUT",
        body: { compatibility, expectedVersion: sku.version, reason: why },
      });
      onSaved();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <details className="compatibility-editor">
      <summary>Thông số Build PC: {sku.code}</summary>
      <form onSubmit={save} className="admin-form">
        <p>
          Chỉ nhập thông số đã xác minh theo nhà sản xuất. Để trống khi chưa
          biết; danh sách phân tách bằng dấu phẩy. Mã BIOS phải khớp dữ liệu hỗ
          trợ đã kiểm chứng, không chỉ tên socket.
        </p>
        <label>
          Loại linh kiện
          <select
            aria-label={"Loại linh kiện " + sku.code}
            value={type}
            onChange={(e) => {
              T(e.target.value);
              V({});
            }}
          >
            <option value="">Không tham gia Build PC</option>
            {Object.keys(fields).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        {(fields[type] || []).map(([key, label, kind]) =>
          kind === "boolean" ? (
            <label key={key}>
              {label}
              <select
                value={values[key] === undefined ? "" : String(values[key])}
                onChange={(e) => change(key, e.target.value)}
              >
                <option value="">Chưa rõ</option>
                <option value="true">Có</option>
                <option value="false">Không</option>
              </select>
            </label>
          ) : (
            <FormField
              key={key}
              label={label}
              type={kind === "number" ? "number" : "text"}
              min={kind === "number" ? 1 : undefined}
              max={kind === "number" ? 10000 : undefined}
              value={
                Array.isArray(values[key])
                  ? values[key].join(", ")
                  : (values[key] ?? "")
              }
              onChange={(e) => change(key, e.target.value)}
            />
          ),
        )}
        {["mainboard", "gpu", "psu"].includes(type) &&
          ["pcie8", "hpwr16", "eps8"].map((k) => {
            const key = type === "psu" ? "connectors" : "requiredConnectors";
            return (
              <FormField
                key={k}
                label={(type === "psu" ? "Số đầu có sẵn " : "Số đầu cần ") + k}
                type="number"
                min={0}
                max={k === "pcie8" ? 12 : 4}
                value={values[key]?.[k] ?? ""}
                onChange={(e) =>
                  change(key, { ...values[key], [k]: e.target.value })
                }
              />
            );
          })}
        <FormField
          label="Nguồn thông số / lý do cập nhật"
          required
          minLength={3}
          maxLength={300}
          value={why}
          onChange={(e) => W(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <Button type="submit" busy={busy}>
          Lưu thông số Build PC
        </Button>
      </form>
    </details>
  );
}
