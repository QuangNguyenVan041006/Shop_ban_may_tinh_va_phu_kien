import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  isPlaceholderBanner,
  StoreBannerArtwork,
} from "./StoreBannerArtwork.jsx";
export function Banner({ slides = [] }) {
  const [index, I] = useState(0),
    [paused, P] = useState(false);
  const count = slides.length;
  useEffect(() => {
    I(0);
  }, [count]);
  useEffect(() => {
    if (
      paused ||
      count < 2 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setInterval(() => I((i) => (i + 1) % count), 5000);
    return () => clearInterval(timer);
  }, [paused, count]);
  if (!count) return null;
  const current = slides[index % count];
  return (
    <div
      className="banner"
      onMouseEnter={() => P(true)}
      onMouseLeave={() => P(false)}
      onFocusCapture={() => P(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) P(false);
      }}
    >
      <Link to={current.target}>
        {isPlaceholderBanner(current.image) ? (
          <StoreBannerArtwork hero target={current.target} />
        ) : (
          <img
            src={current.image}
            alt={current.title}
            width="1600"
            height="578"
            fetchPriority="high"
          />
        )}
      </Link>
      {count > 1 && (
        <>
          <button
            type="button"
            className="prev"
            aria-label="Banner trước"
            onClick={() => I((index + count - 1) % count)}
          >
            <ChevronLeft />
          </button>
          <button
            type="button"
            className="next"
            aria-label="Banner sau"
            onClick={() => I((index + 1) % count)}
          >
            <ChevronRight />
          </button>
          <div className="dots">
            {slides.map((s, i) => (
              <button
                type="button"
                key={s.id}
                aria-label={"Banner " + (i + 1)}
                aria-pressed={index === i}
                className={index === i ? "active" : ""}
                onClick={() => I(i)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
