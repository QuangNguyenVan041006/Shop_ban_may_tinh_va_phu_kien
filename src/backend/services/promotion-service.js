import { AppError } from "../utils/app-error.js";
import { fingerprint } from "./checkout-policy-service.js";
export async function couponDiscount(tx, session, code, snapshot) {
  if (!code) return { discountTotal: 0, coupon: null };
  if (!session.userId)
    throw new AppError(
      422,
      "COUPON_LOGIN_REQUIRED",
      "Vui lòng đăng nhập để áp dụng mã giảm giá theo tài khoản.",
    );
  code = code.trim().toUpperCase();
  await tx.$queryRawUnsafe(
    'SELECT id FROM "Promotion" WHERE code=$1 FOR UPDATE',
    code,
  );
  const p = await tx.promotion.findUnique({ where: { code } }),
    now = new Date();
  if (!p || !p.active || p.startsAt > now || p.endsAt <= now)
    throw new AppError(
      422,
      "COUPON_UNAVAILABLE",
      "Mã chưa có hiệu lực hoặc đã ngừng áp dụng.",
    );
  const [total, used] = await Promise.all([
    tx.promotionUse.count({ where: { promotionId: p.id, releasedAt: null } }),
    tx.promotionUse.count({
      where: { promotionId: p.id, userId: session.userId, releasedAt: null },
    }),
  ]);
  if (total >= p.maxUses || used >= p.perUserLimit)
    throw new AppError(
      409,
      "COUPON_LIMIT",
      "Mã đã hết lượt hoặc tài khoản đã dùng đủ số lượt.",
    );
  const skus = await tx.sku.findMany({
    where: { id: { in: snapshot.lines.map((l) => l.skuId) } },
    select: { id: true, product: { select: { categoryId: true } } },
  });
  const eligible = snapshot.lines.filter(
    (l) =>
      (!p.skuIds.length && !p.categoryIds.length) ||
      p.skuIds.includes(l.skuId) ||
      p.categoryIds.includes(
        skus.find((s) => s.id === l.skuId)?.product.categoryId,
      ),
  );
  const subtotal = eligible.reduce((n, l) => n + l.lineTotal, 0);
  if (!subtotal || subtotal < p.minimumSubtotal)
    throw new AppError(
      422,
      "COUPON_CONDITIONS",
      "Giá trị hàng đủ điều kiện chưa đạt mức tối thiểu của mã.",
    );
  const discountTotal = Math.min(
    subtotal,
    Number(p.maximumDiscount),
    p.kind === "percent"
      ? Number((BigInt(subtotal) * BigInt(p.value)) / 100n)
      : p.value,
  );
  if (discountTotal < 1)
    throw new AppError(
      422,
      "COUPON_CONDITIONS",
      "Mã không tạo được ưu đãi cho giỏ hiện tại.",
    );
  return {
    discountTotal,
    coupon: {
      id: p.id,
      code: p.code,
      name: p.name,
      version: p.version,
      fingerprint: fingerprint({ id: p.id, version: p.version, discountTotal }),
      eligibleSkuIds: eligible.map((l) => l.skuId),
    },
  };
}
export function discountedLines(lines, coupon, discountTotal) {
  if (!coupon || !discountTotal)
    return lines.map((l) => ({ ...l, discountTotal: 0 }));
  const eligible = lines.filter((l) => coupon.eligibleSkuIds.includes(l.skuId)),
    total = eligible.reduce((n, l) => n + l.lineTotal, 0);
  let allocated = 0,
    left = eligible.length;
  return lines.map((l) => {
    if (!coupon.eligibleSkuIds.includes(l.skuId))
      return { ...l, discountTotal: 0 };
    const discount =
      --left === 0
        ? discountTotal - allocated
        : Number((BigInt(discountTotal) * BigInt(l.lineTotal)) / BigInt(total));
    allocated += discount;
    return { ...l, discountTotal: discount, lineTotal: l.lineTotal - discount };
  });
}
export const releasePromotion = (tx, orderId) =>
  tx.promotionUse.updateMany({
    where: { orderId, releasedAt: null },
    data: { releasedAt: new Date() },
  });
