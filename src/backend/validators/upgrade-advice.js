import { z } from "zod";
const integer = (min, max) =>
  z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(min).max(max));
export const upgradeQuery = z
  .object({
    kind: z.enum(["ram", "ssd"]),
    boardSkuId: z.string().uuid().optional(),
    minPrice: integer(0, 1_000_000_000).default(0),
    maxPrice: integer(0, 1_000_000_000).default(1_000_000_000),
    currentMemoryType: z.enum(["DDR3", "DDR4", "DDR5"]).optional(),
    currentRamGB: integer(0, 4096).optional(),
    usedSlots: integer(0, 64).optional(),
    storageInterface: z.enum(["SATA", "M2_NVME", "M2_SATA"]).optional(),
    freePort: z.enum(["yes", "no"]).optional(),
    page: integer(1, 100000).default(1),
  })
  .strict()
  .refine((v) => v.minPrice <= v.maxPrice, {
    path: ["maxPrice"],
    message: "Giá tối đa phải lớn hơn hoặc bằng tối thiểu.",
  })
  .refine(
    (v) =>
      v.kind !== "ram" ||
      (!(v.currentRamGB === 0 && v.usedSlots > 0) &&
        !(v.currentRamGB > 0 && v.usedSlots === 0)),
    {
      path: ["usedSlots"],
      message:
        "Dung lượng RAM và số khe đang dùng mâu thuẫn. Hãy kiểm tra lại hoặc chọn Không biết.",
    },
  );
