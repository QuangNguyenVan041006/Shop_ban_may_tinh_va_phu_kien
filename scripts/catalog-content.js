import fs from "node:fs";
import { slugify } from "../src/frontend/utils/slugify.js";

const summaries = {
  "pc-gaming": [
    "Cấu hình máy tính dành cho nhu cầu chơi game và giải trí tại nhà.",
    "Đối chiếu CPU, card đồ họa và RAM với yêu cầu của trò chơi. Màn hình và thiết bị ngoại vi được chọn riêng nếu không nằm trong cấu hình.",
  ],
  "pc-workstation": [
    "Máy tính phục vụ thiết kế, dựng hình và xử lý nội dung số.",
    "Chọn cấu hình theo phần mềm sử dụng, dung lượng dự án và nhu cầu nâng cấp RAM, lưu trữ.",
  ],
  cpu: [
    "Bộ vi xử lý dành cho việc lắp mới hoặc nâng cấp máy tính.",
    "Kiểm tra socket, chipset và phiên bản BIOS của bo mạch chủ; lựa chọn bộ tản nhiệt phù hợp trước khi lắp đặt.",
  ],
  mainboard: [
    "Bo mạch chủ kết nối các thành phần trong cấu hình PC.",
    "Đối chiếu socket CPU, chuẩn RAM, kích thước case và số khe lưu trữ cần sử dụng.",
  ],
  ram: [
    "Bộ nhớ dành cho nâng cấp khả năng đa nhiệm của máy tính.",
    "Kiểm tra chuẩn DDR, loại DIMM/SO-DIMM và giới hạn bộ nhớ của thiết bị. Không lắp chung các thế hệ DDR khác nhau.",
  ],
  "vga-card-man-hinh": [
    "Card đồ họa cho các tác vụ hiển thị, chơi game và xử lý hình ảnh.",
    "Kiểm tra chiều dài card, công suất nguồn, đầu cấp điện và cổng kết nối màn hình trước khi lắp.",
  ],
  "o-cung-ssd-hdd": [
    "Thiết bị lưu trữ cho hệ điều hành, ứng dụng và dữ liệu.",
    "Đối chiếu chuẩn kết nối, kích thước ổ và khe cắm được thiết bị hỗ trợ. Sao lưu dữ liệu trước khi thay ổ.",
  ],
  "man-hinh": [
    "Màn hình dành cho góc học tập, làm việc hoặc giải trí.",
    "Chọn độ phân giải, tần số quét và cổng kết nối theo thiết bị đang sử dụng. Kiểm tra khả năng xuất hình của máy tính.",
  ],
  laptop: [
    "Máy tính xách tay cho nhu cầu sử dụng linh hoạt.",
    "Đối chiếu mã phiên bản, cấu hình RAM/SSD và hệ điều hành. Các phiên bản cùng dòng máy có thể có thông số khác nhau.",
  ],
  "ban-phim": [
    "Bàn phím cho góc làm việc và chơi game.",
    "Chọn bố cục phím và kết nối phù hợp thiết bị. Kiểm tra loại switch và khả năng thay switch theo đúng phiên bản.",
  ],
  chuot: [
    "Chuột máy tính cho thao tác hằng ngày và giải trí.",
    "Lựa chọn theo kích thước bàn tay, kiểu cầm và kết nối. Với mẫu không dây, kiểm tra đầu thu hoặc Bluetooth được hỗ trợ.",
  ],
  "tai-nghe": [
    "Tai nghe cho nghe nhạc, trao đổi trực tuyến và chơi game.",
    "Kiểm tra cổng kết nối và khả năng sử dụng micro trên thiết bị. Tính năng âm thanh phụ thuộc phiên bản và nền tảng hỗ trợ.",
  ],
  "ghe-gaming": [
    "Ghế dành cho không gian làm việc và giải trí tại bàn.",
    "Đối chiếu kích thước ghế, giới hạn tải trọng và khả năng điều chỉnh với người dùng. Lắp ráp theo hướng dẫn đi kèm.",
  ],
  "tan-nhiet": [
    "Giải pháp làm mát cho bộ vi xử lý trong cấu hình PC.",
    "Kiểm tra socket, chiều cao tản hoặc vị trí lắp radiator và khoảng trống RAM trước khi lắp đặt.",
  ],
  "vo-case": [
    "Vỏ máy tính để lắp đặt và bố trí linh kiện PC.",
    "Đối chiếu kích thước mainboard, chiều dài VGA, chiều cao tản và vị trí gắn ổ lưu trữ.",
  ],
  "nguon-psu": [
    "Bộ nguồn cung cấp điện cho các thành phần máy tính.",
    "Chọn công suất, chuẩn nguồn và số đầu cấp điện theo cấu hình. Không dùng lẫn dây modular từ các bộ nguồn khác nhau.",
  ],
};

export function productFacts(specs = []) {
  return specs
    .filter((s) => typeof s === "string" && s.trim())
    .map((text, index) => {
      const colon = text.indexOf(":");
      if (colon > 0 && colon < 90)
        return {
          label: text.slice(0, colon).trim(),
          value: text.slice(colon + 1).trim(),
        };
      const component =
        /^(CPU|Mainboard|Ram|RAM|VGA|Nguồn|Ổ [Cc]ứng)\s+(.+)$/u.exec(text);
      return component
        ? { label: component[1], value: component[2] }
        : { label: "Đặc điểm " + (index + 1), value: text };
    });
}
export function productDescription(item) {
  const [summary, advice] = summaries[item.categorySlug] || [
    "Sản phẩm dành cho máy tính và góc làm việc.",
    "Đối chiếu phiên bản và thông số với thiết bị trước khi lựa chọn.",
  ];
  return [
    "## Tổng quan",
    summary,
    ...(item.facts.length
      ? [
          "## Đặc điểm nổi bật",
          ...item.facts.slice(0, 5).map((f) => `- ${f.label}: ${f.value}`),
        ]
      : []),
    "## Gợi ý lựa chọn",
    advice,
    ...(item.sourceUrl ? ["## Nguồn tham khảo", item.sourceUrl] : []),
    "## Lưu ý",
    "Danh mục tham khảo dùng để trải nghiệm website. Giá, tồn kho và bảo hành của cửa hàng cần được xác nhận trước khi mua bán thực tế.",
  ].join("\n\n");
}
export function researchedProducts() {
  const file = new URL(
    "../src/backend/database/samples/researched-products.json",
    import.meta.url,
  );
  return fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8")).products.map((p) => ({
        ...p,
        id: "gvn-" + p.sourceId,
        categorySlug: p.category,
        image: p.images[0].local,
        specs: p.facts.map((f) => f.label + ": " + f.value),
      }))
    : [];
}
export function referenceBrand(product) {
  if (product.brand !== "TTG") return product.brand;
  const names = [
    "SSTC",
    "HIKSEMI",
    "HIKVISION",
    "G.SKILL",
    "LEXAR",
    "COLORFUL",
    "GIGABYTE",
    "ASUS",
    "MSI",
    "ZOTAC",
    "SANDISK",
    "SAMSUNG",
    "KINGSTON",
    "CRUCIAL",
    "WD",
    "FSP",
  ];
  return (
    names.find((brand) => product.name.toUpperCase().includes(brand)) ||
    product.brand
  );
}
export function contentCode(label) {
  return "ref_" + slugify(label).replaceAll("-", "_").slice(0, 65);
}
