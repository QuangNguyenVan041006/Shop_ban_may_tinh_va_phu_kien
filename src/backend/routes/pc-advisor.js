import { validate } from "../validators/common.js";
import { pcAdvisorQuery } from "../validators/pc-advisor.js";
import { recommendPcs } from "../services/pc-advisor-service.js";
import { sendData } from "../utils/response.js";
export function pcAdvisorRoutes(router, db) {
  router.get("/pc-advisor", async (req, res) =>
    sendData(res, await recommendPcs(db, validate(pcAdvisorQuery, req.query))),
  );
}
