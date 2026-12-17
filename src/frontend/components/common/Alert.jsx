import React from "react";
export function Alert({ kind = "error", children }) {
  if (!children) return null;
  return (
    <div
      className={"alert alert-" + kind}
      role={kind === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
