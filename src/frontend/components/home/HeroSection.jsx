import React from "react";
import { Link } from "react-router-dom";
import { Banner } from "./Banner.jsx";
import { isPlaceholderBanner } from "../../utils/banner.js";
import { heroPromos } from "../../config/home-carousel.js";
import { ArrowUpRight } from "lucide-react";
export function HeroSection({ banners = [] }) {
  if (!banners.length) return null;
  return (
    <div className="hero">
      <Banner slides={banners.filter((b) => b.slot === "hero")} />
      <div className="promos showcase-promos">
        {banners
          .filter((b) => b.slot === "promo")
          .slice(0, 3)
          .map((b, i) => {
            const promo = heroPromos[i];
            return (
              <Link
                key={b.id}
                to={isPlaceholderBanner(b.image) ? promo.target : b.target}
                className={
                  isPlaceholderBanner(b.image)
                    ? `showcase-promo showcase-promo--${promo.theme}`
                    : ""
                }
              >
                {isPlaceholderBanner(b.image) ? (
                  <>
                    <div className="showcase-promo-copy">
                      <h3>{promo.title}</h3>
                      <p>{promo.description}</p>
                      <span>
                        Khám phá <ArrowUpRight size={15} aria-hidden="true" />
                      </span>
                    </div>
                    <div className="showcase-promo-art">
                      <img
                        src={promo.image}
                        alt=""
                        width="260"
                        height="180"
                        loading="lazy"
                      />
                      {promo.secondaryImage && (
                        <img
                          className="showcase-promo-secondary"
                          src={promo.secondaryImage}
                          alt=""
                          width="100"
                          height="100"
                          loading="lazy"
                        />
                      )}
                    </div>
                  </>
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
            );
          })}
      </div>
    </div>
  );
}
