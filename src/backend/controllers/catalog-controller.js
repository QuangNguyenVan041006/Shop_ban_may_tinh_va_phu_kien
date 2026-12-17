import { catalogService } from "../services/catalog-service.js";
import { storefrontService } from "../services/storefront-service.js";
import {
  productQuerySchema,
  productSlugSchema,
} from "../validators/catalog.js";
import { validate } from "../validators/common.js";
import { sendData, jsonSafe } from "../utils/response.js";
export function catalogController(db) {
  const service = catalogService(db);
  return {
    categories: async (req, res) => sendData(res, await service.categories()),
    brands: async (req, res) => sendData(res, await service.brands()),
    list: async (req, res) =>
      res.json(
        jsonSafe(await service.list(validate(productQuerySchema, req.query))),
      ),
    detail: async (req, res) =>
      sendData(
        res,
        await service.detail(validate(productSlugSchema, req.params.slug)),
      ),
    related: async (req, res) =>
      sendData(
        res,
        await service.related(validate(productSlugSchema, req.params.slug)),
      ),
    storefront: async (req, res) =>
      sendData(res, await storefrontService(db).read()),
  };
}
