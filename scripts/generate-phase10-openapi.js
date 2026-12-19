import fs from "node:fs";
const spec = JSON.parse(fs.readFileSync("docs/phase-9/openapi.json", "utf8"));
spec.info.version = "0.9.0";
spec.info.description =
  "Through Phase 10, local-only acceptance: isolated production-mode HTTPS loopback stack, checkout pause, protected aggregate operations endpoints, local verification and encrypted restore rehearsal. No public production deployment.";
spec.components.securitySchemes.OperationsBearer = {
  type: "http",
  scheme: "bearer",
  description:
    "OPS_TOKEN from a local secret file. Caddy blocks these routes; invoke inside the API container. Never a customer token.",
};
spec.paths["/shop/status"] = {
  get: {
    operationId: "shopStatus",
    summary: "Public checkout availability; no private configuration.",
    responses: { 200: { description: "{data:{checkoutEnabled:boolean}}" } },
  },
};
for (const path of ["metrics", "summary"])
  spec.paths["/ops/" + path] = {
    get: {
      operationId: "operations_" + path,
      summary:
        path === "metrics"
          ? "Process-local bounded Prometheus counters/histograms without URL/user labels."
          : "Queue counts only; no recipient, bank account, order identity, body or credential.",
      security: [{ OperationsBearer: [] }],
      responses: {
        200: {
          description:
            path === "metrics"
              ? "Prometheus text, no-store. Counters reset when process restarts."
              : "JSON {data:{checkedAt,queues:{emailPending,emailFailed,bankExceptions,expiredPending,carrierPending,emailOldestDelaySeconds}}}, no-store.",
        },
        404: {
          description:
            "Absent/wrong token or request through the public-facing local Caddy route.",
        },
      },
    },
  };
for (const path of ["/checkout/quote", "/orders"])
  if (spec.paths[path]?.post)
    spec.paths[path].post.responses["503"] = {
      description:
        "CHECKOUT_PAUSED when SHOP_CHECKOUT_ENABLED=false; existing order POST replay with same key/body remains readable without another allocation.",
    };
for (const endpoint of ["/admin/products", "/admin/products/{id}"])
  for (const method of ["post", "patch"]) {
    const operation = spec.paths[endpoint]?.[method];
    if (!operation) continue;
    operation.responses["409"] = {
      ...(operation.responses["409"] || {}),
      description:
        "PRODUCT_SLUG_CONFLICT identifies the product already using this slug in error.fields[0] (path=slug, existingProductId, existingProductStatus). The rejected create/update changes no product; an existing product may keep its own slug. Other version/reference conflicts also return 409.",
    };
  }
spec.paths["/payment-methods"].get.description =
  "cod and bank_qr indicate currently usable checkout methods, including checkout policy readiness and shop pause. checkoutConfigured reports valid policy, qrConfigured reports merchant SePay readiness, localDemo marks a testOnly policy used on an allowed local development database. Credentials are never returned.";
spec.paths["/payment-methods"].get.responses["200"].content[
  "application/json"
].schema.properties.data = {
  type: "object",
  properties: {
    cod: { type: "boolean" },
    bank_qr: { type: "boolean" },
    checkoutConfigured: { type: "boolean" },
    qrConfigured: { type: "boolean" },
    localDemo: { type: "boolean" },
    environment: {
      type: ["string", "null"],
      enum: ["sandbox", "production", null],
    },
    onlineHoldSeconds: { type: "integer" },
  },
};
spec.paths["/auth/register"].post.requestBody.content[
  "application/json"
].schema.properties.confirmPassword = {
  type: "string",
  minLength: 6,
  maxLength: 128,
  writeOnly: true,
  description:
    "Registration UI requires this field. When supplied to the API it must match password; optional for existing API clients.",
};
spec.paths["/auth/change-password"] = {
  post: {
    operationId: "changeCurrentPassword",
    summary:
      "Change the signed-in user's password after verifying the current password; revoke all sessions and outstanding reset tokens.",
    security: [{ LocalSession: [] }, { ProductionSession: [] }],
    parameters: [
      {
        name: "X-CSRF-Token",
        in: "header",
        required: true,
        schema: { type: "string" },
        description: "Cookie-bound token from GET /auth/csrf.",
      },
    ],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["currentPassword", "newPassword", "confirmPassword"],
            properties: {
              currentPassword: { type: "string", minLength: 1, maxLength: 128 },
              newPassword: { type: "string", minLength: 6, maxLength: 128 },
              confirmPassword: {
                type: "string",
                minLength: 6,
                maxLength: 128,
                description: "Must match newPassword.",
              },
            },
          },
        },
      },
    },
    responses: {
      200: {
        description:
          "Password changed; session cookie cleared. Sign in again with the new password.",
      },
      400: { description: "CURRENT_PASSWORD_INVALID" },
      401: { description: "Unauthenticated or stale/revoked session" },
      403: { description: "Invalid CSRF or origin" },
      422: {
        description:
          "Invalid confirmation, password length or unchanged password",
      },
      429: {
        description: "At most five attempts per account per 15-minute window",
      },
    },
  },
};
const paymentInput = spec.components.schemas.PaymentSettingsInput;
paymentInput.properties.mode = {
  type: "string",
  enum: ["sepay", "manual"],
  default: "sepay",
  description:
    "manual displays an uploaded company QR image without API keys; omitted mode preserves the SePay API contract.",
};
paymentInput.properties.qrImageKey = {
  type: "string",
  pattern: "^/media/[a-f0-9]{64}\\.webp$",
  description:
    "Must reference an existing uploaded MediaAsset. Required when enabling manual image QR.",
};
paymentInput.required = [
  "expectedVersion",
  "reason",
  "enabled",
  "memoPrefix",
  "onlineHoldSeconds",
];
paymentInput.allOf = [
  {
    if: { properties: { mode: { const: "manual" } }, required: ["mode"] },
    then: {
      allOf: [
        {
          if: {
            properties: { enabled: { const: true } },
            required: ["enabled"],
          },
          then: { required: ["qrImageKey"] },
        },
        {
          not: {
            anyOf: [
              { required: ["apiToken"] },
              { required: ["webhookSecret"] },
            ],
          },
        },
      ],
    },
    else: {
      required: ["bankCode", "bankGateway", "accountNumber", "accountHolder"],
    },
  },
];
spec.paths["/payment-methods"].get.responses["200"].content[
  "application/json"
].schema.properties.data.properties.qrMode = {
  type: "string",
  enum: ["sepay", "manual"],
};
spec.paths["/payment-methods"].get.responses["200"].content[
  "application/json"
].schema.properties.data.properties.qrImageUrl = {
  type: ["string", "null"],
  description: "Uploaded company QR preview when manual image mode is enabled.",
};
spec.paths["/admin/payment-settings"].put.description +=
  " Manual mode requires an existing uploaded QR image when enabled, no SePay keys; version and owner permissions are enforced. Existing orders keep their original image snapshot.";
spec.paths["/orders/{id}/payment-link"].post.description +=
  " For manual_qr payments returns the stored company QR image, order amount/reference and confirmationMode=manual; displaying the image does not mark the order paid.";
const bankList = spec.paths["/admin/bank-transfers"].get;
bankList.description =
  "Permission payments.reconcile required. Search, filter and sort bank transactions; returns paginated rows with related payment/order identifiers and meta.summary across all filtered rows in the same database snapshot. totalAmount is transaction volume, not account balance.";
bankList.parameters = bankList.parameters.filter(
  (parameter) => !["q", "from", "to", "sort"].includes(parameter.name),
);
bankList.parameters.push(
  {
    name: "q",
    in: "query",
    schema: { type: "string", maxLength: 200 },
    description:
      "Case-insensitive provider/reference/content/payment reference or order number search.",
  },
  ...["from", "to"].map((name) => ({
    name,
    in: "query",
    schema: { type: "string", format: "date" },
    description:
      name === "from"
        ? "Inclusive start of Vietnam calendar day (UTC+07:00)."
        : "Inclusive end of Vietnam calendar day (UTC+07:00); must not precede from.",
  })),
  {
    name: "sort",
    in: "query",
    schema: {
      type: "string",
      enum: [
        "date_desc",
        "date_asc",
        "amount_desc",
        "amount_asc",
        "reference_asc",
        "reference_desc",
        "order_asc",
        "order_desc",
      ],
      default: "date_desc",
    },
  },
);
const bankStatus = bankList.parameters.find(
  (parameter) => parameter.name === "status",
);
if (bankStatus) {
  bankStatus.schema.enum = [
    ...new Set([
      ...(bankStatus.schema.enum || []),
      "reconciled",
      "needs_review",
    ]),
  ];
  bankStatus.description =
    "Raw transaction status, or aggregate reconciled/needs_review group.";
}
bankList.responses["200"].content["application/json"].schema.properties.meta = {
  type: "object",
  properties: {
    page: { type: "integer" },
    pageSize: { type: "integer" },
    total: { type: "integer" },
    totalPages: { type: "integer" },
    summary: {
      type: "object",
      properties: {
        total: { type: "integer" },
        totalAmount: {
          type: "integer",
          description:
            "Sum of transaction values in VND, including incoming and outgoing volume.",
        },
        reconciled: { type: "integer" },
        needsReview: { type: "integer" },
      },
    },
  },
};
fs.mkdirSync("docs/phase-10", { recursive: true });
fs.writeFileSync(
  "docs/phase-10/openapi.json",
  JSON.stringify(spec, null, 2) + "\n",
);
console.log(
  "Phase 10 OpenAPI generated: " + Object.keys(spec.paths).length + " paths.",
);
