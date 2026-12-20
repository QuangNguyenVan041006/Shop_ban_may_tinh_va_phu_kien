import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { supportLinks } from "../../config/support-links.js";

function ChannelIcon({ id }) {
  if (id === "zalo")
    return (
      <span className="floating-support-zalo" aria-hidden="true">
        Zalo
      </span>
    );
  return (
    <svg
      viewBox="0 0 32 32"
      width="30"
      height="30"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M16 3C8.8 3 3.5 8.1 3.5 14.9c0 3.8 1.6 7 4.4 9.2v4.8l4.5-2.5c1.2.3 2.4.5 3.6.5 7.2 0 12.5-5.1 12.5-12S23.2 3 16 3Z"
      />
      <path
        fill="#1479f4"
        d="m7.8 19.1 7-7.4 4.1 3 5.3-3-6.9 7.4-4.1-3-5.4 3Z"
      />
    </svg>
  );
}

export function FloatingSupport() {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const root = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (event.type === "keydown" && event.key === "Escape") {
        setOpen(false);
        root.current?.querySelector(".floating-support-toggle")?.focus();
      } else if (
        event.type === "pointerdown" &&
        !root.current?.contains(event.target)
      )
        setOpen(false);
    }
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open]);
  return (
    <aside
      ref={root}
      className={`floating-support${open ? " is-open" : ""}`}
      aria-label="Liên hệ hỗ trợ"
    >
      <div className="floating-support-channels" id="floating-support-channels">
        {supportLinks.map((channel) => {
          const label = channel.url
            ? `Liên hệ qua ${channel.name} (mở tab mới)`
            : `${channel.name} — Chưa cấu hình`;
          const content = (
            <>
              <ChannelIcon id={channel.id} />
              <span className="floating-support-tooltip" aria-hidden="true">
                {channel.name}
                {!channel.url && <small>Chưa cấu hình</small>}
              </span>
              {!channel.url && (
                <span className="floating-support-pending" aria-hidden="true" />
              )}
            </>
          );
          return channel.url ? (
            <a
              key={channel.id}
              className={`floating-support-channel floating-support-${channel.id}`}
              href={channel.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
            >
              {content}
            </a>
          ) : (
            <button
              key={channel.id}
              type="button"
              className={`floating-support-channel floating-support-${channel.id} is-unconfigured`}
              aria-label={label}
              aria-disabled="true"
              onClick={() =>
                setNotice(
                  `${channel.name} chưa được cấu hình đường dẫn liên hệ.`,
                )
              }
            >
              {content}
            </button>
          );
        })}
      </div>
      <button
        className="floating-support-toggle"
        type="button"
        aria-label={open ? "Thu gọn hỗ trợ" : "Mở liên hệ hỗ trợ"}
        aria-expanded={open}
        aria-controls="floating-support-channels"
        onClick={() => {
          setOpen(!open);
          setNotice("");
        }}
      >
        {open ? (
          <X size={23} aria-hidden="true" />
        ) : (
          <MessageCircle size={24} aria-hidden="true" />
        )}
        <span>{open ? "Đóng" : "Hỗ trợ"}</span>
      </button>
      {notice && (
        <div className="floating-support-notice" role="status">
          {notice}
          <button
            type="button"
            aria-label="Đóng thông báo hỗ trợ"
            onClick={() => setNotice("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </aside>
  );
}
