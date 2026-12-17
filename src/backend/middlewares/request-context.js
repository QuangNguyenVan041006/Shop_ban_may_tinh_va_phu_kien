import { randomUUID } from "node:crypto";
export function requestContext(logger) {
  return (req, res, next) => {
    req.requestId = randomUUID();
    res.set("X-Request-Id", req.requestId);
    req.log = logger.child({ requestId: req.requestId });
    const start = performance.now();
    res.once("finish", () => {
      req.log.info(
        {
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        "request completed",
      );
    });
    next();
  };
}
