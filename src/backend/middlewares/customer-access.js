import { requireUser } from "./security.js";

// Public browsing remains available. Shopping/account tools require a signed-in user,
// including requests carrying a legacy guest cart or guest order-access cookie.
const accountTools =
  /^\/(?:cart|checkout|orders|guest-order-access|favorites|reviews|compare|builds)(?:\/|$)|^\/payments\/by-reference(?:\/|$)/i;
export function customerAccess(sessions) {
  const auth = requireUser(sessions);
  return (req, res, next) =>
    accountTools.test(req.path) &&
    !(
      (req.method === "GET" &&
        /^\/builds\/(?:options|shared\/[^/]+)\/?$/i.test(req.path)) ||
      (req.method === "POST" &&
        /^\/builds\/(?:validate|quote(?:\/pdf)?)\/?$/i.test(req.path))
    )
      ? auth(req, res, next)
      : next();
}
