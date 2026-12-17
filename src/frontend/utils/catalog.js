import { slugify } from "./slugify.js";
export const url = (category) =>
  "/catalog" +
  (category ? "?category=" + encodeURIComponent(slugify(category)) : "");
