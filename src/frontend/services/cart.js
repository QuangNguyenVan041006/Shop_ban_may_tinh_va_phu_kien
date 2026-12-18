import { request, ensureCsrf } from "./http.js";
export const fetchCart = async (signal) => {
  await ensureCsrf(signal);
  return (await request("/cart", { signal })).data;
};
export const addCartItem = (body) =>
  request("/cart/items", { method: "POST", body }).then((r) => r.data);
export const changeCartItem = (id, body) =>
  request("/cart/items/" + encodeURIComponent(id), {
    method: body.quantity > 0 ? "PATCH" : "DELETE",
    body,
  }).then((r) => r.data);
export const quoteCart = (body) =>
  request("/checkout/quote", { method: "POST", body }).then((r) => r.data);
export const placeOrder = (body, key) =>
  request("/orders", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body,
  }).then((r) => r.data);

export const clearRemoteCart = (body) =>
  request("/cart", { method: "DELETE", body }).then((r) => r.data);
