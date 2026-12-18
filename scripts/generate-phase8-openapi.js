import fs from "node:fs";
import { z } from "zod";
import { paymentSettingsInput } from "../src/backend/validators/payment-settings.js";
import { promotionInput } from "../src/backend/validators/promotions.js";
import {
  refundInput,
  refundActionInput,
} from "../src/backend/validators/payments.js";
const spec = JSON.parse(fs.readFileSync("docs/phase-7/openapi.json", "utf8"));
spec.info.version = "0.7.0";
spec.info.description =
  "Implemented through Phase 8. SePay bank QR, authenticated webhook inbox, server-side payment confirmation/reconciliation, encrypted owner settings, refund approvals with bank debit evidence and transactional promotions. Disabled by default until merchant account configuration and staging verification. No banking password stored, no browser-supplied paid status, no automatic outgoing money transfer.";
const ref = (n) => ({ $ref: "#/components/schemas/" + n }),
  uuid = { type: "string", format: "uuid" },
  str = { type: "string" },
  integer = { type: "integer" };
for (const [name, schema] of Object.entries({
  PaymentSettingsInput: paymentSettingsInput,
  PromotionInput: promotionInput,
  PaymentRefundInput: refundInput,
  PaymentRefundActionInput: refundActionInput,
}))
  spec.components.schemas[name] = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
  });
for (const k of ["apiToken", "webhookSecret"])
  spec.components.schemas.PaymentSettingsInput.properties[k].writeOnly = true;
spec.components.schemas.PaymentSettingsView = {
  type: "object",
  required: ["version", "hasApiToken", "hasWebhookSecret"],
  properties: {
    version: integer,
    configuration: {
      type: ["object", "null"],
      description:
        "Public merchant settings only: enabled, environment, bankCode, bankGateway, accountNumber, accountHolder, memoPrefix, onlineHoldSeconds, webhookAuth.",
    },
    hasApiToken: { type: "boolean" },
    hasWebhookSecret: { type: "boolean" },
    secretsUnreadable: { type: "boolean" },
    updatedAt: { type: "string", format: "date-time" },
  },
};
spec.components.schemas.PaymentView = {
  type: "object",
  properties: {
    id: uuid,
    orderId: uuid,
    reference: str,
    provider: { const: "sepay" },
    amount: { type: "integer", minimum: 1 },
    currency: { const: "VND" },
    status: {
      enum: ["pending", "succeeded", "cancelled", "expired", "failed"],
    },
    version: integer,
    expiresAt: { type: "string", format: "date-time" },
    paidAt: { type: ["string", "null"], format: "date-time" },
    exception: { type: ["string", "null"] },
    refunds: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: uuid,
          amount: integer,
          status: str,
          createdAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
};
spec.components.schemas.PaymentStatusView = {
  type: "object",
  properties: {
    payment: { anyOf: [ref("PaymentView"), { type: "null" }] },
    paymentStatus: {
      enum: [
        "pending",
        "paid",
        "cancelled",
        "review_required",
        "partially_refunded",
        "refunded",
      ],
    },
    orderStatus: str,
    orderNumber: str,
  },
};
spec.components.schemas.PaymentQrView = {
  type: "object",
  required: [
    "qrImageUrl",
    "amount",
    "content",
    "accountNumber",
    "bankCode",
    "accountHolder",
    "expiresAt",
  ],
  properties: {
    qrImageUrl: {
      type: "string",
      format: "uri",
      description:
        "Fixed https://vietqr.app/img origin, query values generated from immutable server payment snapshot.",
    },
    amount: integer,
    content: str,
    accountNumber: str,
    bankCode: str,
    accountHolder: str,
    expiresAt: { type: "string", format: "date-time" },
    environment: { enum: ["sandbox", "production"] },
  },
};
spec.components.schemas.PaymentRefundView = {
  type: "object",
  properties: {
    id: uuid,
    paymentId: uuid,
    reference: str,
    amount: integer,
    status: {
      enum: [
        "requested",
        "approved",
        "unknown",
        "succeeded",
        "rejected",
        "failed",
      ],
    },
    version: integer,
    serviceCaseId: { type: ["string", "null"], format: "uuid" },
    bankTransferId: { type: ["string", "null"], format: "uuid" },
    evidence: { type: ["string", "null"] },
  },
};
spec.components.schemas.BankTransferActionInput = {
  type: "object",
  additionalProperties: false,
  required: ["expectedVersion", "action", "reason", "evidence"],
  properties: {
    expectedVersion: { type: "integer", minimum: 1 },
    action: { enum: ["match", "refund_exception"] },
    paymentId: uuid,
    debitId: uuid,
    reason: { type: "string", minLength: 3, maxLength: 300 },
    evidence: { type: "string", minLength: 3, maxLength: 150 },
  },
};
spec.components.schemas.SePayWebhook = {
  type: "object",
  required: [
    "id",
    "gateway",
    "transactionDate",
    "accountNumber",
    "content",
    "transferType",
    "transferAmount",
  ],
  properties: {
    id: {
      oneOf: [
        { type: "integer", minimum: 1 },
        { type: "string", maxLength: 100 },
      ],
    },
    gateway: { type: "string", maxLength: 50 },
    transactionDate: {
      type: "string",
      description: "YYYY-MM-DD HH:mm:ss in Hanoi timezone.",
    },
    accountNumber: { type: "string", maxLength: 50 },
    content: { type: "string", maxLength: 2000 },
    transferType: { enum: ["in", "out"] },
    transferAmount: { type: "integer", minimum: 1, maximum: 1000000000000 },
    referenceCode: { type: ["string", "null"], maxLength: 150 },
    code: { type: ["string", "null"] },
    subAccount: { type: ["string", "null"] },
  },
  description:
    "Accumulated bank balances/description may be sent by SePay but are discarded. code is not trusted to select the order; content must contain an exact payment reference.",
};
const session = [{ LocalSession: [] }, { ProductionSession: [] }],
  customer = [...session, { GuestOrderAccess: [] }];
function endpoint(
  path,
  method,
  summary,
  {
    permission,
    body,
    output,
    publicRoute = false,
    owned = false,
    key = false,
    created = false,
    description = "",
    query = [],
  } = {},
) {
  const parameters = [];
  for (const m of path.matchAll(/\{([^}]+)\}/g))
    parameters.push({
      name: m[1],
      in: "path",
      required: true,
      schema: m[1] === "reference" ? str : uuid,
    });
  if (method !== "get" && !publicRoute)
    parameters.push({
      name: "X-CSRF-Token",
      in: "header",
      required: true,
      schema: str,
    });
  if (key)
    parameters.push({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: uuid,
    });
  parameters.push(...query);
  const op = {
    operationId: "phase8" + method + path.replace(/[^A-Za-z0-9]/g, ""),
    summary,
    description:
      (permission ? "Permission: " + permission + ". " : "") + description,
    security: publicRoute ? [] : owned ? customer : session,
    parameters,
    responses: {
      [created ? 201 : 200]: {
        description: "Success. Money is integer VND; dates are UTC ISO.",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                data: output ? ref(output) : {},
                meta: { type: "object" },
              },
            },
          },
        },
      },
      ...Object.fromEntries(
        [401, 403, 404, 409, 422, 429, 502, 503].map((c) => [
          c,
          {
            description: {
              401: "Unauthenticated",
              403: "Permission/CSRF denied",
              404: "Not found or not owned",
              409: "Version/state/idempotency conflict",
              422: "Validation or promotion condition failed",
              429: "Rate limited",
              502: "SePay API unavailable or invalid",
              503: "Merchant settings missing/disabled/unreadable",
            }[c],
            content: { "application/json": { schema: ref("ErrorEnvelope") } },
          },
        ]),
      ),
    },
  };
  if (body)
    op.requestBody = {
      required: true,
      content: { "application/json": { schema: ref(body) } },
    };
  spec.paths[path] ||= {};
  spec.paths[path][method] = op;
  return op;
}
endpoint("/payment-methods", "get", "Available checkout methods", {
  publicRoute: true,
  description:
    "cod and bank_qr booleans, SePay environment, online hold seconds. No credentials returned.",
});
endpoint(
  "/admin/payment-settings",
  "get",
  "Read payment configuration without secrets",
  { permission: "payments.configure", output: "PaymentSettingsView" },
);
endpoint(
  "/admin/payment-settings",
  "put",
  "Save SePay merchant settings and write-only secrets",
  {
    permission: "payments.configure",
    body: "PaymentSettingsInput",
    output: "PaymentSettingsView",
    description:
      "Optimistic expectedVersion (0 if absent). Omitted secrets retain existing values; supplying both can recover encrypted credentials after key rotation. AES-GCM storage; audit records changed flags only. Merchant account/environment changes blocked while pending/unresolved captured payments exist.",
  },
);
endpoint(
  "/admin/payment-settings/test",
  "post",
  "Test saved SePay token and account presence",
  {
    permission: "payments.configure",
    description:
      "GET fixed SePay bank-accounts endpoint. Returns connected/accountMatched/environment/message only, no token or balances.",
  },
);
endpoint(
  "/orders/{id}/payment",
  "get",
  "Official order payment/refund status",
  { owned: true, output: "PaymentStatusView" },
);
endpoint(
  "/payments/by-reference/{reference}",
  "get",
  "Resolve payment status after verifying order ownership",
  { owned: true, output: "PaymentStatusView" },
);
endpoint(
  "/orders/{id}/payment-link",
  "post",
  "Get bank QR image URL and immutable transfer details",
  {
    owned: true,
    output: "PaymentQrView",
    description:
      "Empty JSON body only. Pending/unexpired order, payment and owner/guest proof required. Does not mark paid and does not create another order/payment.",
  },
);
const paging = [
  {
    name: "page",
    in: "query",
    schema: { type: "integer", minimum: 1, default: 1 },
  },
  {
    name: "pageSize",
    in: "query",
    schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
  },
];
endpoint("/admin/payments", "get", "Payment queue with order and refunds", {
  permission: "payments.reconcile",
  query: [
    ...paging,
    { name: "status", in: "query", schema: str },
    { name: "q", in: "query", schema: str },
  ],
});
endpoint("/admin/payments/{id}", "get", "Payment evidence and refund history", {
  permission: "payments.reconcile",
});
endpoint(
  "/admin/payments/{id}/reconcile",
  "post",
  "Read SePay API and apply missing matching receipts",
  {
    permission: "payments.reconcile",
    description:
      "Read-only remote API, one query per payment per minute. All returned transfers validated locally; up to 10 pages of 100 with paging delay. No client supplied success flag.",
  },
);
endpoint(
  "/admin/payments/{id}/refunds",
  "post",
  "Request a bank-transfer refund",
  {
    permission: "payments.reconcile",
    body: "PaymentRefundInput",
    output: "PaymentRefundView",
    created: true,
    key: true,
    description:
      "Captured payment only. Approved after-sales case with exact amount required except cancelled/expired orders. Requested/approved/unknown refunds reserve available captured funds.",
  },
);
endpoint(
  "/admin/payment-refunds/{id}/actions",
  "post",
  "Approve or reconcile refund against a verified outgoing bank transaction",
  {
    permission:
      "returns.approve for approve/reject; payments.reconcile otherwise",
    body: "PaymentRefundActionInput",
    output: "PaymentRefundView",
    key: true,
    description:
      "No automatic outgoing money transfer. confirm_success requires approved refund and unused matching BankTransfer debit (same bank, account, amount, environment and eligible date). Creates refund cash event once, updates service case when linked.",
  },
);
endpoint(
  "/admin/bank-transfers",
  "get",
  "Bank inbox and unresolved exception queue",
  {
    permission: "payments.reconcile",
    query: [
      ...paging,
      { name: "status", in: "query", schema: str },
      { name: "direction", in: "query", schema: { enum: ["in", "out"] } },
    ],
  },
);
spec.components.schemas.ImportSePayTransferInput = {
  type: "object",
  additionalProperties: false,
  required: ["providerId"],
  properties: { providerId: uuid },
};
endpoint(
  "/admin/bank-transfers/import",
  "post",
  "Fetch transaction UUID from SePay API",
  {
    permission: "payments.reconcile",
    body: "ImportSePayTransferInput",
    description:
      "No manual transaction fabrication. Imports authenticated API data, then processes the transfer.",
  },
);
endpoint(
  "/admin/bank-transfers/{id}/actions",
  "post",
  "Match an unmatched receipt or settle an exceptional credit refund",
  {
    permission: "payments.reconcile; refund_exception also returns.approve",
    body: "BankTransferActionInput",
    key: true,
    description:
      "Preserves original memo and stores separately audited matching reference. Extra-credit refund requires unused same-bank/account/environment debit equal to full exceptional amount. Does not double-count order collection/refund cash.",
  },
);
endpoint(
  "/payment-webhooks/sepay",
  "post",
  "Verify and persist SePay bank webhook",
  {
    publicRoute: true,
    body: "SePayWebhook",
    created: true,
    description:
      "Raw JSON <=32KB. HMAC-SHA256 timestamp.raw_body with configured secret, timestamp +/-300 seconds, or explicitly selected Apikey authentication. Unique environment/provider ID and digest conflict checks. Stores minimal bank transaction, responds before asynchronous matching. New checkout disable does not discard old receipts.",
  },
);
const wh = spec.paths["/payment-webhooks/sepay"].post;
wh.parameters = [
  {
    name: "X-SePay-Signature",
    in: "header",
    schema: str,
    description: "sha256=hex, required for HMAC mode.",
  },
  {
    name: "X-SePay-Timestamp",
    in: "header",
    schema: str,
    description: "Unix seconds for HMAC mode.",
  },
  {
    name: "Authorization",
    in: "header",
    schema: str,
    description: "Apikey <secret>, only for explicitly configured apikey mode.",
  },
];
wh.responses[201] = {
  description: "Durably stored or already received",
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["success"],
        properties: { success: { const: true } },
      },
    },
  },
};
endpoint(
  "/admin/promotions",
  "get",
  "Paginated promotion configuration and active usage counts",
  {
    permission: "promotions.write",
    query: [...paging, { name: "q", in: "query", schema: str }],
  },
);
endpoint("/admin/promotions", "post", "Create promotion", {
  permission: "promotions.write",
  body: "PromotionInput",
  created: true,
  description:
    "Code immutable. Account login required for redemption; integer fixed/percent discount with cap, eligible subtotal, date window, SKU/category scope, total/per-account limits.",
});
endpoint(
  "/admin/promotions/{id}",
  "patch",
  "Edit/disable a versioned promotion",
  {
    permission: "promotions.write",
    body: "PromotionInput",
    description:
      "Cannot reduce total limit below held uses or mutate code. Edits invalidate previous quote snapshots; archived order snapshots remain unchanged.",
  },
);
for (const path of ["/checkout/quote", "/orders"]) {
  let schema =
    spec.paths[path].post.requestBody.content["application/json"].schema;
  if (schema.$ref)
    schema = spec.components.schemas[schema.$ref.split("/").pop()];
  schema.properties.paymentMethod = {
    enum: ["cod", "bank_qr"],
    ...(path.includes("quote") ? { default: "cod" } : {}),
  };
}
spec.paths["/checkout/quote"].post.description +=
  " Phase 8: optional couponCode is validated at quote and order creation. Public QR availability comes from /payment-methods; unconfigured QR returns 503. Coupon-eligible lines receive exact integer discount allocation.";
spec.paths["/orders"].post.description +=
  " Phase 8: bank_qr creates one pending SePay payment and reserves stock/coupon quota atomically. Online hold time comes from encrypted merchant settings. Signed webhook or authenticated SePay API receipt with exact account/bank/memo/amount confirms; late money records review_required without reviving inventory. Existing COD behavior remains supported.";
function updatePaymentSchemas(value) {
  if (!value || typeof value !== "object") return;
  if (value.properties?.paymentMethod) value.properties.paymentMethod = {type:"string",enum:["cod","bank_qr"]};
  if (value.properties?.paymentStatus) value.properties.paymentStatus = {type:"string",enum:["pending","paid","cancelled","review_required","partially_refunded","refunded"]};
  for (const child of Object.values(value)) updatePaymentSchemas(child);
}
updatePaymentSchemas(spec);
fs.mkdirSync("docs/phase-8", { recursive: true });
fs.writeFileSync(
  "docs/phase-8/openapi.json",
  JSON.stringify(spec, null, 2) + "\n",
);
console.log("Phase 8 OpenAPI paths: " + Object.keys(spec.paths).length);
