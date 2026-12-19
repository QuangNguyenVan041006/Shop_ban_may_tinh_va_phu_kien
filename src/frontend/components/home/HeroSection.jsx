import React from "react";
import { Link } from "react-router-dom";
import { Banner } from "./Banner.jsx";
import {
  isPlaceholderBanner,
  StoreBannerArtwork,
} from "./StoreBannerArtwork.jsx";
export function HeroSection({ banners = [] }) {
  if (!banners.length) return null;
  return (
    <div className="hero">
      <Banner slides={banners.filter((b) => b.slot === "hero")} />
      <div className="promos">
        {banners
          .filter((b) => b.slot === "promo")
          .slice(0, 3)
          .map((b) => (
            <Link key={b.id} to={b.target}>
              {isPlaceholderBanner(b.image) ? (
                <StoreBannerArtwork target={b.target} />
              ) : (
                <img
                  src={b.image}
                  alt={b.title}
                  width="526"
                  height="274"
                  loading="lazy"
                />
              )}
            </Link>
          ))}
      </div>
    </div>
  );
}
