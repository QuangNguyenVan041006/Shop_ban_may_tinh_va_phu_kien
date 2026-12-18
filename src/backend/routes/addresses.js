import { AppError } from "../utils/app-error.js";
import { sendData } from "../utils/response.js";
import { validate, uuidSchema } from "../validators/common.js";
import { address } from "../validators/account.js";
import { missing } from "./account-context.js";
export function addressRoutes(router, db, sessions, context) {
  const { auth, csrf } = context;
  router.get("/addresses", auth, async (req, res) =>
    sendData(
      res,
      await db.address.findMany({
        where: { userId: req.user.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ),
  );
  router.post("/addresses", auth, csrf, async (req, res) => {
    const data = validate(address, req.body);
    const created = await db.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(
        'SELECT id FROM "User" WHERE id=$1::uuid FOR UPDATE',
        req.user.id,
      );
      if ((await tx.address.count({ where: { userId: req.user.id } })) >= 20)
        throw new AppError(
          409,
          "ADDRESS_LIMIT",
          "Bạn có thể lưu tối đa 20 địa chỉ.",
        );
      return tx.address.create({ data: { ...data, userId: req.user.id } });
    });
    sendData(res, created, 201);
  });
  router.patch("/addresses/:id", auth, csrf, async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      data = validate(address, req.body);
    const count = await db.address.updateMany({
      where: { id, userId: req.user.id },
      data,
    });
    if (!count.count) throw missing();
    sendData(
      res,
      await db.address.findFirst({ where: { id, userId: req.user.id } }),
    );
  });
  router.delete("/addresses/:id", auth, csrf, async (req, res) => {
    const id = validate(uuidSchema, req.params.id),
      r = await db.address.deleteMany({ where: { id, userId: req.user.id } });
    if (!r.count) throw missing();
    sendData(res, { deleted: true });
  });
}
