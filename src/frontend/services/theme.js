export const themeKey = "pcshop:store-theme:v1";
const eventName = "pcshop:theme-changed";
let preference = "light";
let sessionOnly = false;
export function getTheme() {
  if (sessionOnly) return preference;
  try {
    const stored = localStorage.getItem(themeKey);
    if (stored === "dark" || stored === "light") preference = stored;
    else preference = "light";
  } catch {
    sessionOnly = true;
    /* The toggle still works when storage is unavailable. */
  }
  return preference;
}
export function setTheme(value) {
  preference = value === "dark" ? "dark" : "light";
  try {
    localStorage.setItem(themeKey, preference);
  } catch {
    sessionOnly = true;
    /* Session-only preference. */
  }
  window.dispatchEvent(new Event(eventName));
}
export function subscribeTheme(listener) {
  const storage = (event) => {
    if (event.key === themeKey || event.key === null) {
      sessionOnly = false;
      listener();
    }
  };
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(eventName, listener);
    window.removeEventListener("storage", storage);
  };
}
export function applyStoreTheme(theme, staff = false) {
  document.documentElement.dataset.storeTheme = staff ? "light" : theme;
}
export function initializeTheme() {
  const path = location.hash.replace(/^#/, "").split("?")[0];
  applyStoreTheme(
    getTheme(),
    path === "/admin" || path.startsWith("/admin/") || path === "/staff/login",
  );
}
