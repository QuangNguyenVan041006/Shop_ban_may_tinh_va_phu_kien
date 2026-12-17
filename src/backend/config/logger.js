import pino from "pino";
export function createLogger(config, stream) {
  return pino(
    {
      level: config.LOG_LEVEL,
      base: { service: "pcshop-api" },
      redact: {
        paths: [
          "password",
          "passwordHash",
          "token",
          "csrfToken",
          "DATABASE_URL",
          "SESSION_SECRET",
          "req.headers.cookie",
          "req.headers.authorization",
          "req.body",
          "res.headers.set-cookie",
        ],
        censor: "[REDACTED]",
      },
    },
    stream,
  );
}
