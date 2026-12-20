import { validate } from "../validators/common.js";
import { upgradeQuery } from "../validators/upgrade-advice.js";
import { upgradeAdvice } from "../services/upgrade-advice-service.js";
import { sendData } from "../utils/response.js";
export function upgradeAdviceRoutes(router, db) {
  router.get("/upgrade-advice", async (req, res) =>
    sendData(res, await upgradeAdvice(db, validate(upgradeQuery, req.query))),
  );
}
