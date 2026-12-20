import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Layers,
  Sparkles,
} from "lucide-react";
import { isPlaceholderBanner } from "../../utils/banner.js";
import { heroCollections, heroIntervalMs } from "../../config/home-carousel.js";

export function Banner({ slides = [] }) {
  const custom = slides
    .filter((s) => !isPlaceholderBanner(s.image))
    .map((s) => ({
      ...s,
      id: s.id || s.image,
      custom: true,
      label: s.title || "Bộ sưu tập",
    }));
  const items = slides.some((s) => isPlaceholderBanner(s.image))
    ? [...heroCollections, ...custom]
    : custom;
  const signature = items.map((s) => s.id).join("|"),
    count = items.length;
  const [index, setIndex] = useState(0),
    [revision, setRevision] = useState(0);
  const [hovered, setHovered] = useState(false),
    [keyboardFocus, setKeyboardFocus] = useState(false);
  const [visible, setVisible] = useState(!document.hidden),
    [inView, setInView] = useState(true);
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const root = useRef(null),
    remaining = useRef(heroIntervalMs),
    touch = useRef(null);
  const active = count ? index % count : 0;
  const running =
    count > 1 && !hovered && !keyboardFocus && visible && inView && !reduced;
  useEffect(() => {
    setIndex(0);
  }, [signature]);
  useEffect(() => {
    remaining.current = heroIntervalMs;
  }, [active, revision, signature]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motion = () => setReduced(media.matches),
      visibility = () => setVisible(!document.hidden);
    media.addEventListener("change", motion);
    document.addEventListener("visibilitychange", visibility);
    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([entry]) => setInView(entry.isIntersecting),
            { threshold: 0.15 },
          )
        : null;
    if (root.current) observer?.observe(root.current);
    return () => {
      media.removeEventListener("change", motion);
      document.removeEventListener("visibilitychange", visibility);
      observer?.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!running) return;
    const started = performance.now();
    let fired = false;
    const timer = setTimeout(() => {
      fired = true;
      setIndex((i) => (i + 1) % count);
    }, remaining.current);
    return () => {
      clearTimeout(timer);
      if (!fired)
        remaining.current = Math.max(
          0,
          remaining.current - (performance.now() - started),
        );
    };
  }, [running, active, revision, count, signature]);
  function choose(next) {
    setIndex((next + count) % count);
    setRevision((n) => n + 1);
  }
  if (!count) return null;
  const current = items[active],
    featureIcons = [Gauge, Layers, Sparkles];
  return (
    <section
      ref={root}
      className="showcase-carousel"
      aria-label="Bộ sưu tập nổi bật"
      aria-roledescription="carousel"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setHovered(false);
      }}
      onFocusCapture={(e) => {
        if (e.target.matches(":focus-visible")) setKeyboardFocus(true);
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardFocus(false);
      }}
    >
      <div
        className={`showcase-stage showcase-stage--${current.theme || "custom"}`}
        onTouchStart={(e) => {
          if (e.target.closest("a,button")) {
            touch.current = null;
            return;
          }
          touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          if (!touch.current || count < 2) return;
          const dx = e.changedTouches[0].clientX - touch.current.x,
            dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3)
            choose(active + (dx < 0 ? 1 : -1));
        }}
      >
        {items.map((slide, i) => (
          <div
            key={slide.id}
            className={`showcase-slide showcase-slide--${slide.theme || "custom"}${i === active ? " is-active" : ""}`}
            aria-hidden={i !== active}
          >
            {slide.custom ? (
              <Link
                className="showcase-custom-link"
                to={slide.target}
                tabIndex={i === active ? 0 : -1}
              >
                <img
                  src={slide.image}
                  alt={slide.title}
                  width="1600"
                  height="578"
                  fetchPriority={i === 0 ? "high" : "auto"}
                />
              </Link>
            ) : (
              <>
                <div className="showcase-copy">
                  <span className="showcase-eyebrow">
                    <Sparkles size={15} aria-hidden="true" />
                    {slide.eyebrow}
                  </span>
                  <h2>
                    {slide.title[0]}
                    <br />
                    {slide.title[1]}
                  </h2>
                  <p>{slide.description}</p>
                  <div className="showcase-actions">
                    <Link
                      className="showcase-primary"
                      to={slide.target}
                      tabIndex={i === active ? 0 : -1}
                    >
                      {slide.cta}
                      <ArrowRight size={19} aria-hidden="true" />
                    </Link>
                    <Link
                      className="showcase-secondary"
                      to="/catalog"
                      tabIndex={i === active ? 0 : -1}
                    >
                      Xem tất cả
                    </Link>
                  </div>
                  <div className="showcase-features">
                    {slide.features.map((label, j) => {
                      const Icon = featureIcons[j];
                      return (
                        <span key={label}>
                          <Icon size={16} aria-hidden="true" />
                          {label}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div
                  className={`showcase-visual showcase-visual--${slide.theme}`}
                >
                  <span className="showcase-orbit" aria-hidden="true" />
                  <span className="showcase-plinth" aria-hidden="true" />
                  <div className="showcase-product-float">
                    <img
                      className="showcase-product"
                      src={slide.image}
                      alt={slide.imageAlt}
                      width="900"
                      height="760"
                      fetchPriority={i === 0 ? "high" : "auto"}
                    />
                    {slide.secondaryImage && (
                      <img
                        className="showcase-product-secondary"
                        src={slide.secondaryImage}
                        alt="Chuột gaming"
                        width="300"
                        height="300"
                      />
                    )}
                  </div>
                  <Link
                    className="showcase-product-tag"
                    to={slide.target}
                    tabIndex={i === active ? 0 : -1}
                  >
                    <span>
                      <strong>{slide.tag}</strong>
                      <small>{slide.caption}</small>
                    </span>
                    <span className="showcase-tag-arrow">
                      <ArrowRight size={18} aria-hidden="true" />
                    </span>
                  </Link>
                </div>
              </>
            )}
          </div>
        ))}
        {count > 1 && (
          <div className="showcase-controls">
            <div className="showcase-arrows">
              <button
                type="button"
                aria-label="Banner trước"
                onClick={() => choose(active - 1)}
              >
                <ChevronLeft size={19} />
              </button>
              <button
                type="button"
                aria-label="Banner sau"
                onClick={() => choose(active + 1)}
              >
                <ChevronRight size={19} />
              </button>
            </div>
          </div>
        )}
      </div>
      {count > 1 && (
        <div className="showcase-tabs" aria-label="Bộ sưu tập">
          {items.map((s, i) => (
            <button
              type="button"
              key={s.id}
              aria-pressed={i === active}
              onClick={() => choose(i)}
            >
              <img src={s.image} alt="" width="90" height="65" />
              <span className="showcase-tab-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <strong>{s.label}</strong>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
