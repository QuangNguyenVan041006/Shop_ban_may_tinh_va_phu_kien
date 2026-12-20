import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "../../hooks/useTheme.js";
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const label =
    theme === "dark"
      ? "Chuyển sang giao diện sáng"
      : "Chuyển sang giao diện tối";
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={theme === "dark"}
      title={label}
    >
      {theme === "dark" ? (
        <Sun size={23} aria-hidden="true" />
      ) : (
        <Moon size={23} aria-hidden="true" />
      )}
      <span className="theme-tooltip" aria-hidden="true">
        {theme === "dark" ? "Chuyển sang sáng" : "Chuyển sang tối"}
      </span>
    </button>
  );
}
