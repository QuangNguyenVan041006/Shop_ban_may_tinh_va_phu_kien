import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { Modal } from "../common/Modal.jsx";
import { tetOffer } from "../../config/tet-offer.js";
import { storeConfig } from "../../config/runtime.js";
import { TetFestiveEffects, TetFlowerFrame } from "./TetFestiveEffects.jsx";
import {
  tetOfferSnoozed,
  snoozeTetOffer,
  tetSnoozeKey,
} from "../../services/tet-offer-preference.js";
import { useStore } from "../../context/StoreContext.jsx";
import { TetOfferSilhouette } from "./TetOfferSilhouette.jsx";

export function TetWelcomeOffer({ blocked = false }) {
  const [pending, setPending] = useState(
    () => tetOffer.enabled && !tetOfferSnoozed(),
  );
  const { setNotice } = useStore();
  const close = useCallback(() => setPending(false), []);
  function snooze() {
    const saved = snoozeTetOffer();
    close();
    setNotice(
      saved
        ? "Đã ẩn thông báo Tết trong 3 giờ."
        : "Trình duyệt không cho lưu tùy chọn. Thông báo có thể xuất hiện lại khi tải trang.",
    );
  }
  useEffect(() => {
    const login = (event) =>
      setPending(
        tetOffer.enabled &&
          event.detail?.customer === true &&
          !tetOfferSnoozed(),
      );
    const reset = () => setPending(false);
    const preferenceChanged = (event) => {
      if (event.key === tetSnoozeKey && tetOfferSnoozed()) setPending(false);
    };
    window.addEventListener("pcshop:login-completed", login);
    window.addEventListener("pcshop:auth-changed", reset);
    window.addEventListener("pcshop:auth-expired", reset);
    window.addEventListener("storage", preferenceChanged);
    return () => {
      window.removeEventListener("pcshop:login-completed", login);
      window.removeEventListener("pcshop:auth-changed", reset);
      window.removeEventListener("pcshop:auth-expired", reset);
      window.removeEventListener("storage", preferenceChanged);
    };
  }, []);
  if (!pending || blocked || !tetOffer.enabled) return null;
  return (
    <Modal
      title={tetOffer.title}
      onClose={close}
      className="tet-offer-dialog"
      overlayClassName="tet-offer-overlay"
      hideTitle
      decoration={<TetFestiveEffects />}
    >
      <div className="tet-offer-shell">
        <TetOfferSilhouette />
        <div className="tet-lantern tet-lantern-left" aria-hidden="true" />
        <div className="tet-lantern tet-lantern-right" aria-hidden="true" />
        <TetFlowerFrame />
        <div className="tet-offer-content">
          <p className="tet-offer-brand">
            {storeConfig.name} <span>• HÀ NỘI</span>
          </p>
          <div className="tet-offer-eyebrow">
            <Sparkles size={15} aria-hidden="true" />
            {tetOffer.eyebrow}
            <Sparkles size={15} aria-hidden="true" />
          </div>
          <h3>
            {tetOffer.headline}
            <strong>{tetOffer.highlight}</strong>
          </h3>
          <p className="tet-offer-description">{tetOffer.description}</p>
          <div className="tet-offer-showcase">
            <span className="tet-offer-badge">{tetOffer.badge}</span>
            {tetOffer.offerText && (
              <p className="tet-offer-benefit">{tetOffer.offerText}</p>
            )}
            <div className="tet-offer-products">
              {tetOffer.products.map((product) => (
                <div key={product.name}>
                  <div className="tet-offer-product-image">
                    <img
                      src={product.image}
                      alt={product.name}
                      width="200"
                      height="160"
                    />
                  </div>
                  <strong>{product.name}</strong>
                  <span>{product.caption}</span>
                </div>
              ))}
            </div>
          </div>
          <Link className="tet-offer-cta" to={tetOffer.target} onClick={close}>
            {tetOffer.ctaLabel}
            <ArrowRight size={21} aria-hidden="true" />
          </Link>
          <p className="tet-offer-terms">{tetOffer.terms}</p>
          <div className="tet-offer-dismiss-actions">
            <button type="button" className="tet-offer-later" onClick={close}>
              Để sau, tiếp tục mua sắm
            </button>
            <button type="button" className="tet-offer-snooze" onClick={snooze}>
              Không hiện lại trong 3 giờ
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
