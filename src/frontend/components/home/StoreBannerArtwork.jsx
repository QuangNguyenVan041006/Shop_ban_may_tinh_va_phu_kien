import React from "react";
import { ArrowUpRight, Cpu, Gamepad2, Monitor } from "lucide-react";

export function isPlaceholderBanner(image = "") {
  return /^\/assets\/development-(hero|catalog)\.svg(?:\?.*)?$/.test(image);
}

export function StoreBannerArtwork({ target = "", hero = false }) {
  const component = target.includes("category=cpu");
  const monitor = target.includes("category=man-hinh");
  const Icon = component ? Cpu : monitor ? Monitor : Gamepad2;
  const title = hero
    ? "Góc máy mới. Cảm hứng mới."
    : component
      ? "Nâng cấp sức mạnh"
      : monitor
        ? "Mở rộng tầm nhìn"
        : "Sẵn sàng vào game";
  const image = component
    ? "250_1072101157_cpu_intel_core_i7_12700kf_3_8ghz_turbo_up_to_5_0ghz_12_nhan_20_luong_20mb_cache_125w_socket_intel_lga_1700_alder_lake.jpg"
    : monitor
      ? "250_1072100638_pc_ttg_office_i5_14400_ram_8gb_ssd_256gb_kem_man_hinh_windows_11_pro__1_.png"
      : "250_1063688299_pc_amd_gaming_ryzen_7_9800x3d_rtx_5070_ti_16gb_oc_all_new_bao_hanh_36_t__5_.png";
  return (
    <div
      className={`store-banner-art ${hero ? "store-banner-art--hero" : "store-banner-art--promo"} ${component ? "store-banner-art--components" : monitor ? "store-banner-art--display" : ""}`}
    >
      <div className="store-banner-copy">
        <span className="store-banner-eyebrow">
          <Icon size={16} aria-hidden="true" />
          {hero
            ? "PC & PHỤ KIỆN · HÀ NỘI"
            : component
              ? "LINH KIỆN PC"
              : monitor
                ? "GÓC LÀM VIỆC"
                : "PC GAMING"}
        </span>
        <strong>{title}</strong>
        <p>
          {hero
            ? "Từ học tập, làm việc đến những trận game yêu thích. Khám phá cấu hình phù hợp với bạn."
            : component
              ? "Khám phá bộ vi xử lý cho cấu hình của bạn."
              : monitor
                ? "Khám phá màn hình cho học tập và làm việc."
                : "Tìm cấu hình cho phong cách chơi của bạn."}
        </p>
        <span className="store-banner-cta">
          {hero ? "Khám phá sản phẩm" : "Xem danh mục"}
          <ArrowUpRight size={18} aria-hidden="true" />
        </span>
        {hero && (
          <span className="store-banner-caption">
            PC GAMING / LINH KIỆN / PHỤ KIỆN
          </span>
        )}
      </div>
      <div className="store-banner-visual" aria-hidden="true">
        <span className="store-banner-orbit" />
        <img
          src={`/assets/${image}`}
          alt=""
          width="400"
          height="400"
          loading={hero ? "eager" : "lazy"}
          fetchPriority={hero ? "high" : "auto"}
        />
        {hero && (
          <span className="store-banner-tag">
            <span />
            BUILD YOUR NEXT SETUP
          </span>
        )}
      </div>
    </div>
  );
}
