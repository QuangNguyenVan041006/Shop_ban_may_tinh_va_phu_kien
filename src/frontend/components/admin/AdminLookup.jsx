import React, { useState } from "react";
import { request } from "../../services/admin.js";
import { useAsyncResource } from "../../hooks/useAsyncResource.js";
import { Pager } from "./AdminCommon.jsx";
export function AdminLookup({
  path,
  label,
  value,
  onChange,
  optional = false,
  filter,
}) {
  const [q, Q] = useState(""),
    [page, P] = useState(1),
    r = useAsyncResource(
      (signal) =>
        request(
          path + "?page=" + page + "&pageSize=100&q=" + encodeURIComponent(q),
          { signal },
        ),
      path + ":" + q + ":" + page,
    );
  const rows = (r.data?.data || []).filter(filter || (() => true));
  return (
    <div className="admin-lookup">
      <label>
        {label}
        <input
          aria-label={"Tìm " + label.toLowerCase()}
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            P(1);
          }}
          placeholder="Tìm theo tên hoặc mã"
        />
        <select
          aria-label={label}
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          required={!optional}
        >
          <option value="">
            {optional ? "Không chọn" : "Chọn " + label.toLowerCase()}
          </option>
          {value && !rows.some((r) => r.id === value) && (
            <option value={value}>Đang chọn: {value}</option>
          )}
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {row.code ? row.code + " · " : ""}
              {row.name || row.label}
            </option>
          ))}
        </select>
      </label>
      {r.error && <p role="alert">{r.error.message}</p>}
      {r.loading && <p role="status">Đang tải lựa chọn…</p>}
      <Pager meta={r.data?.meta} page={page} onChange={P} />
    </div>
  );
}
