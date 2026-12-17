import { useMockData } from "./config/runtime.js";
import reference from "./reference.json";
export const categories = [
  "PC Gaming",
  "PC Workstation",
  "Linh kiện máy tính",
  "CPU",
  "Mainboard",
  "RAM",
  "VGA - Card màn hình",
  "Ổ cứng SSD, HDD",
  "Tản nhiệt",
  "Vỏ Case",
  "Nguồn PSU",
  "Màn hình",
  "Bàn phím",
  "Chuột",
  "Tai nghe",
  "Laptop",
  "Ghế Gaming",
];
export const groups = [
  "PC Gaming",
  "PC Workstation",
  "CPU",
  "Mainboard",
  "RAM",
  "VGA - Card màn hình",
  "Ổ cứng SSD, HDD",
  "Tản nhiệt",
  "Vỏ Case",
  "Nguồn PSU",
  "Màn hình",
  "Bàn phím",
  "Chuột",
  "Tai nghe",
  "Laptop",
  "Ghế Gaming",
];
const names = [
  [
    "Gaming i5 / RTX 5060",
    "Gaming Ryzen 5 / RTX 5050",
    "Gaming Ultra 7 / RTX 5070",
    "Gaming Ryzen 7 / RTX 5070 Ti",
    "Gaming i5 / RTX 3050",
  ],
  ["Workstation Core i7", "Workstation Ryzen 9"],
  ["Intel Core i5", "AMD Ryzen 7"],
  ["ASUS B760M", "MSI B650M"],
  ["DDR4 16GB", "DDR5 32GB"],
  ["GeForce RTX 5060", "GeForce RTX 5070"],
  ["NVMe 512GB", "NVMe 1TB"],
  ["Tản nhiệt khí RGB", "Tản nhiệt nước 360"],
  ["Case kính RGB", "Case ATX trắng"],
  ["PSU 650W", "PSU 850W"],
  ["Gaming 24 inch 180Hz", "Gaming 27 inch 2K"],
  ["Bàn phím cơ RGB", "Bàn phím TKL"],
  ["Chuột gaming wireless", "Chuột gaming RGB"],
  ["Tai nghe 7.1", "Tai nghe wireless"],
  ["Laptop Gaming 15", "Laptop Office 14"],
  ["Ghế gaming đen", "Ghế gaming trắng"],
];
const base = [
  24000000, 32000000, 4200000, 2800000, 850000, 8900000, 950000, 650000,
  1200000, 1400000, 3200000, 850000, 450000, 650000, 19000000, 3500000,
];
const demoProducts = groups.flatMap((category, i) =>
  names[i].map((name, j) => ({
    id: `${i}-${j}`,
    category,
    name,
    price: base[i] + j * Math.round(base[i] * 0.23),
    old:
      Math.round(((base[i] + j * Math.round(base[i] * 0.23)) * 1.12) / 1000) *
      1000,
    brand:
      i === 2
        ? j
          ? "AMD"
          : "Intel"
        : i === 3
          ? j
            ? "MSI"
            : "ASUS"
          : i === 5
            ? "NVIDIA"
            : "TTG",
    image: `/device-${i}.svg`,
    warranty: i < 12 ? 36 : 12,
  })),
);
const previewProducts = [
  ...reference.products,
  ...demoProducts.filter(
    (p) => !reference.products.some((r) => r.category === p.category),
  ),
].map((p) => ({ ...p, old: Math.max(p.old || p.price, p.price) }));
export const money = (n) => new Intl.NumberFormat("vi-VN").format(n) + " VNĐ";

export const products = useMockData ? previewProducts : [];

export { reference };
