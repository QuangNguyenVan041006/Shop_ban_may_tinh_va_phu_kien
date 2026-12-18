import React, { useState } from "react";
import { request } from "../../services/http.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { FormField } from "../common/FormField.jsx";
import { Button } from "../common/Button.jsx";
import { Alert } from "../common/Alert.jsx";
const load = async (signal) => (await request("/addresses", { signal })).data;
export function AddressBook() {
  const result = useAsyncResource(load, "addresses"),
    [editing, S] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState("");
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget),
      body = Object.fromEntries(
        [
          "recipient",
          "phone",
          "line1",
          "line2",
          "wardName",
          "provinceName",
        ].map((k) => [k, f.get(k).trim()]),
      );
    B(true);
    E("");
    try {
      await request(editing.id ? "/addresses/" + editing.id : "/addresses", {
        method: editing.id ? "PATCH" : "POST",
        body,
      });
      S(null);
      result.retry();
    } catch (err) {
      E(
        err.fields?.length
          ? err.fields.map((f) => f.message).join("; ")
          : err.message,
      );
    } finally {
      B(false);
    }
  }
  async function remove(id) {
    if (!window.confirm("Xóa địa chỉ này?")) return;
    B(true);
    E("");
    try {
      await request("/addresses/" + id, { method: "DELETE" });
      result.retry();
    } catch (err) {
      E(err.message);
    } finally {
      B(false);
    }
  }
  return (
    <section className="panel formpanel account-form">
      <h2 className="heading">Sổ địa chỉ</h2>
      <Alert>{error || result.error?.message}</Alert>
      {result.loading ? (
        <p role="status">Đang tải địa chỉ…</p>
      ) : result.error ? (
        <Button onClick={result.retry}>Thử lại</Button>
      ) : (
        <>
          {!result.data?.length && <p>Chưa có địa chỉ đã lưu.</p>}
          {result.data?.map((a) => (
            <article className="address-card" key={a.id}>
              <strong>
                {a.recipient} · {a.phone}
              </strong>
              <p>
                {[a.line1, a.line2, a.wardName, a.provinceName]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  S(a);
                  E("");
                }}
              >
                Sửa địa chỉ
              </Button>{" "}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => remove(a.id)}
              >
                Xóa địa chỉ
              </Button>
            </article>
          ))}
        </>
      )}
      {editing ? (
        <form key={editing.id || "new"} onSubmit={save} aria-busy={busy}>
          {[
            ["recipient", "Người nhận", 100],
            ["phone", "Điện thoại người nhận", 20],
            ["line1", "Địa chỉ chi tiết", 300],
            ["line2", "Địa chỉ bổ sung", 300],
            ["wardName", "Phường / xã", 100],
            ["provinceName", "Tỉnh / thành phố", 100],
          ].map(([k, label, max]) => (
            <FormField
              key={k}
              label={label}
              name={k}
              defaultValue={
                editing[k] || (k === "provinceName" ? "Hà Nội" : "")
              }
              required={k !== "line2"}
              maxLength={max}
            />
          ))}
          <Button type="submit" busy={busy}>
            Lưu địa chỉ
          </Button>{" "}
          <Button variant="outline" disabled={busy} onClick={() => S(null)}>
            Hủy
          </Button>
        </form>
      ) : (
        <Button
          disabled={busy}
          onClick={() => {
            S({});
            E("");
          }}
        >
          Thêm địa chỉ
        </Button>
      )}
    </section>
  );
}
