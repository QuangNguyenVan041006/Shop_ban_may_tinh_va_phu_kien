import { warrantyEnd } from "../services/aftersales-service.js";
import { sendData } from "../utils/response.js";
import {
  validate,
  uuidSchema,
  paginationSchema,
  pageMeta,
} from "../validators/common.js";
import { missing } from "./account-context.js";
export function customerOrderRoutes(router, db, sessions, context) {
  const { auth } = context;
  const orderView = (o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    version: o.version,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    expiresAt: o.expiresAt,
    canCancel:
      ["pending", "confirmed"].includes(o.status) &&
      o.paymentStatus === "pending",
    createdAt: o.createdAt,
    contact: o.contactSnapshot,
    address: o.addressSnapshot,
    history: o.history?.map((h) => ({
      id: h.id,
      status: h.toStatus,
      reason: h.reason,
      createdAt: h.createdAt,
    })),
    items: o.items?.map((i) => ({
      id: i.id,
      name: i.nameSnapshot,
      quantity: i.quantity,
      lineTotal: i.lineTotal,
      warrantyMonths: i.warrantyMonthsSnapshot,
      warrantyExpiresAt:
        o.completedAt && i.warrantyMonthsSnapshot
          ? warrantyEnd(o.completedAt, i.warrantyMonthsSnapshot)
          : null,
    })),
    totals: {
      subtotal: o.subtotal,
      discountTotal: o.discountTotal,
      shippingFee: o.shippingFee,
      assemblyFee: o.assemblyFee,
      taxTotal: o.taxTotal,
      grandTotal: o.grandTotal,
    },
  });
  router.get("/orders", auth, async (req, res) => {
    const { page, pageSize } = validate(paginationSchema, req.query),
      where = { userId: req.user.id };
    const [orders, total] = await db.$transaction([
      db.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.order.count({ where }),
    ]);
    sendData(res, orders.map(orderView), 200, pageMeta(page, pageSize, total));
  });
  router.get("/orders/:id", auth, async (req, res) => {
    const id = validate(uuidSchema, req.params.id);
    const order = await db.order.findFirst({
      where: { id, userId: req.user.id },
      include: {
        items: true,
        history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      },
    });
    if (!order) throw missing();
    sendData(res, orderView(order));
  });
}
