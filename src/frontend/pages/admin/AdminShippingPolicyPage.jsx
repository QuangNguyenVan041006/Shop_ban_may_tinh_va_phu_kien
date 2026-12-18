import React, { useState } from "react";
import { request } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { FormField } from "../../components/common/FormField.jsx";
import { Button } from "../../components/common/Button.jsx";
import {
  AdminState,
  AdminFeedback,
} from "../../components/admin/AdminCommon.jsx";
export function AdminShippingPolicyPage() {
  const r = useAsyncResource(
      async (signal) => ({
        fulfillment: (await request("/admin/fulfillment-policy", { signal }))
          .data,
        checkout: (await request("/admin/checkout-policy", { signal })).data,
      }),
      "shipping-policy",
    ),
    [error, E] = useState(""),
    [success, S] = useState(""),
    [busy, B] = useState(false);
  async function save(e, kind) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    let body,
      headers = {};
    if (kind === "fulfillment") {
      body = {
        expectedVersion: r.data.fulfillment?.version || 0,
        testOnly: false,
        reason: f.get("reason"),
        configuration: {
          pickup: {
            name: f.get("name"),
            phone: f.get("phone"),
            line1: f.get("line1"),
            provinceId: Number(f.get("provinceId")),
            wardId: Number(f.get("wardId")),
          },
          handlingDays: Number(f.get("handlingDays")),
          returnDays: Number(f.get("returnDays")),
          terms: f.get("terms"),
          serviceCode: f.get("serviceCode"),
        },
      };
    } else {
      headers = { "If-Match": r.data.checkout?.configuration.version || "new" };
      body = {
        testOnly: false,
        reason: f.get("reason"),
        configuration: {
          version: f.get("version"),
          currency: "VND",
          taxMode: "included",
          quoteTtlSeconds: Number(f.get("quoteTtlSeconds")),
          codHoldSeconds: Number(f.get("codHoldSeconds")),
          codMaxAmount: Number(f.get("codMaxAmount")),
          assemblyFee: Number(f.get("assemblyFee")),
          shippingRates: f
            .getAll("provinceName")
            .map((provinceName, i) => ({
              provinceName,
              fee: Number(f.getAll("fee")[i]),
              ...(f.getAll("wardNames")[i]?.trim()
                ? {
                    wardNames: f
                      .getAll("wardNames")
                      [i].split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }
                : {}),
            }))
            .filter((x) => x.provinceName.trim()),
        },
      };
    }
    if (
      !window.confirm("Áp dụng chính sách thực tế đã kiểm duyệt cho cửa hàng?")
    )
      return;
    B(true);
    E("");
    S("");
    try {
      await request(
        "/admin/" +
          (kind === "fulfillment" ? "fulfillment-policy" : "checkout-policy"),
        { method: "PUT", body, headers },
      );
      S("Đã lưu chính sách.");
      r.retry();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel admin-panel">
      <h2>Chính sách giao hàng và hậu mãi</h2>
      <p>
        Chỉ lưu thông tin và mức phí cửa hàng đã chốt. Không có phí hoặc điều
        kiện mẫu tự áp dụng cho khách.
      </p>
      <AdminFeedback error={error} success={success} />
      <AdminState result={r}>
        {r.data && (
          <div key={JSON.stringify(r.data)}>
            <form
              className="admin-form"
              onSubmit={(e) => save(e, "fulfillment")}
            >
              <h3>Địa chỉ lấy hàng Viettel Post và hậu mãi</h3>
              {[
                ["name", "Tên người gửi"],
                ["phone", "Điện thoại người gửi"],
                ["line1", "Địa chỉ lấy hàng đầy đủ"],
                ["provinceId", "ID tỉnh lấy hàng (Viettel Post)", "number"],
                ["wardId", "ID xã/phường lấy hàng (Viettel Post)", "number"],
              ].map(([name, label, type]) => (
                <FormField
                  key={name}
                  name={name}
                  label={label}
                  type={type || "text"}
                  required
                  defaultValue={
                    r.data.fulfillment?.configuration.pickup[name] || ""
                  }
                />
              ))}
              <FormField
                name="serviceCode"
                label="Mã dịch vụ theo hợp đồng Viettel Post"
                defaultValue={
                  r.data.fulfillment?.configuration.serviceCode || ""
                }
                required
              />
              <FormField
                name="handlingDays"
                label="Số ngày xử lý dự kiến"
                type="number"
                min="0"
                max="30"
                required
                defaultValue={
                  r.data.fulfillment?.configuration.handlingDays ?? ""
                }
              />
              <FormField
                name="returnDays"
                label="Thời hạn gửi yêu cầu đổi trả (ngày; 0 = không mở)"
                type="number"
                min="0"
                max="365"
                required
                defaultValue={
                  r.data.fulfillment?.configuration.returnDays ?? ""
                }
              />
              <label>
                Điều kiện đổi trả / bảo hành đã công bố
                <textarea
                  name="terms"
                  aria-label="Điều kiện đổi trả / bảo hành đã công bố"
                  required
                  maxLength="1000"
                  rows="4"
                  defaultValue={r.data.fulfillment?.configuration.terms || ""}
                />
              </label>
              <FormField
                name="reason"
                label="Căn cứ thay chính sách hậu mãi"
                required
              />
              <Button type="submit" busy={busy}>
                Lưu địa chỉ và chính sách hậu mãi
              </Button>
            </form>
            <RateForm
              value={r.data.checkout?.configuration}
              busy={busy}
              onSubmit={(e) => save(e, "checkout")}
            />
          </div>
        )}
      </AdminState>
    </section>
  );
}
function RateForm({ value, busy, onSubmit }) {
  const [count, C] = useState(Math.max(value?.shippingRates.length || 1, 1));
  return (
    <form className="admin-form" onSubmit={onSubmit}>
      <h3>Biểu phí giao khách và điều kiện COD</h3>
      <p>
        Phí giao khách được tính khi báo giá; cước thực tế của hãng được đối
        chiếu riêng, không tự thay tổng đơn đã xác nhận. Phí theo xã/phường ưu
        tiên hơn phí chung của tỉnh.
      </p>
      <FormField
        name="version"
        label="Mã phiên bản mới của biểu phí"
        required
        maxLength={60}
      />
      {[
        ["quoteTtlSeconds", "Báo giá hiệu lực (giây)", 60, 3600],
        ["codHoldSeconds", "Giữ hàng chờ xác nhận COD (giây)", 300, 604800],
        ["codMaxAmount", "Hạn mức COD (VND)", 1, 1000000000],
        ["assemblyFee", "Phí lắp ráp (VND)", 0, 10000000],
      ].map(([name, label, min, max]) => (
        <FormField
          key={name}
          name={name}
          label={label}
          type="number"
          min={min}
          max={max}
          required
          defaultValue={value?.[name] ?? ""}
        />
      ))}
      {Array.from({ length: count }, (_, i) => (
        <fieldset key={i}>
          <legend>Vùng giao {i + 1}</legend>
          <FormField
            name="provinceName"
            label={"Tên tỉnh/thành vùng " + (i + 1)}
            defaultValue={value?.shippingRates[i]?.provinceName || ""}
          />
          <FormField
            name="wardNames"
            label={
              "Tên xã/phường vùng " +
              (i + 1) +
              " (cách nhau bằng dấu phẩy; trống = toàn tỉnh)"
            }
            defaultValue={value?.shippingRates[i]?.wardNames?.join(", ") || ""}
          />
          <FormField
            name="fee"
            label={"Phí giao vùng " + (i + 1) + " (VND)"}
            type="number"
            min="0"
            max="10000000"
            defaultValue={value?.shippingRates[i]?.fee ?? ""}
          />
        </fieldset>
      ))}
      <Button
        variant="outline"
        disabled={count >= 200}
        onClick={() => C(count + 1)}
      >
        Thêm vùng giao
      </Button>
      <p>Để trống tên tỉnh của dòng cần bỏ.</p>
      <FormField name="reason" label="Căn cứ thay biểu phí" required />
      <Button type="submit" busy={busy}>
        Lưu biểu phí giao và COD
      </Button>
    </form>
  );
}
