import { resetCsrf } from "./http.js";

export const authRevisionKey = "pcshop:auth-revision:v1";
// Broadcast an invalidation marker only. Never store account data or session tokens.
export function announceAuthChange(detail) {
  window.dispatchEvent(new CustomEvent("pcshop:auth-changed", { detail }));
  try {
    localStorage.setItem(
      authRevisionKey,
      JSON.stringify({
        revision: crypto.randomUUID(),
        reason:
          detail?.reason === "password-changed"
            ? "password-changed"
            : "session-changed",
      }),
    );
  } catch {
    /* Focus revalidation remains available if browser storage is blocked. */
  }
}

export function subscribeToAuthChanges() {
  function changed(event) {
    if (event.key !== authRevisionKey || !event.newValue) return;
    let reason = "session-changed";
    try {
      if (JSON.parse(event.newValue).reason === "password-changed")
        reason = "password-changed";
    } catch {
      return;
    }
    resetCsrf();
    window.dispatchEvent(
      new CustomEvent("pcshop:auth-changed", { detail: { reason } }),
    );
  }
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}
