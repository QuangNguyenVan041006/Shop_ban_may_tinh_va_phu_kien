import fs from "node:fs";
import { z } from "zod";
import * as v from "../src/backend/validators/fulfillment.js";
import { cashInput } from "../src/backend/validators/admin.js";
const spec = JSON.parse(fs.readFileSync("docs/phase-6/openapi.json", "utf8"));
spec.info.version = "0.6.0";
spec.paths["/auth/register"].post.requestBody.content["application/json"].schema.properties.password.minLength = 6;
spec.info.description =
  "Implemented through Phase 7. Viettel Post adapter is disabled until merchant credentials and sandbox/staging verification. Manual shipments, verified webhook inbox, returns, warranty, inspection, refund approvals and COD remittance evidence are implemented. Cash APIs record already executed payments; they do not transfer money. Email/SMS delivery still requires a configured dispatcher.";
for (const [name, schema] of Object.entries({
  FulfillmentPolicyInput: v.fulfillmentPolicyInput,
  CheckoutPolicyInput: v.checkoutPolicyInput,
  ShipmentInput: v.shipmentInput,
  ShipmentActionInput: v.shipmentActionInput,
  ServiceCaseInput: v.caseInput,
  ServiceCaseActionInput: v.caseActionInput,
  SerialInput: v.serialInput,
  CarrierWebhookInput: v.webhookInput,
  AdminCashInput: cashInput,
}))
  spec.components.schemas[name] = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
  });
const ref = (name) => ({ $ref: "#/components/schemas/" + name });
const str = { type: "string" },
  uuid = { type: "string", format: "uuid" },
  integer = { type: "integer" };
spec.components.schemas.ShipmentView = {
  type: "object",
  required: ["id", "orderId", "status", "version"],
  properties: {
    id: uuid,
    orderId: uuid,
    reference: str,
    trackingNumber: { type: ["string", "null"] },
    mode: { enum: ["manual", "api"] },
    status: {
      enum: [
        "prepared",
        "submitting",
        "unknown",
        "accepted",
        "cancelling",
        "cancelled",
        "in_transit",
        "delivery_failed",
        "returning",
        "returned",
        "delivered",
        "destroyed",
      ],
    },
    version: integer,
    expectedCod: { type: "integer", minimum: 0 },
    carrierFee: { type: ["integer", "null"] },
    exception: { type: ["string", "null"] },
    requestSnapshot: { type: "object" },
    events: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: uuid,
          status: str,
          source: str,
          applied: { type: "boolean" },
          occurredAt: { type: "string", format: "date-time" },
          note: str,
        },
      },
    },
  },
};
spec.components.schemas.ServiceCaseView = {
  type: "object",
  required: ["id", "orderId", "kind", "status", "version"],
  properties: {
    id: uuid,
    orderId: uuid,
    kind: { enum: ["return", "warranty", "delivery_return"] },
    status: {
      enum: [
        "requested",
        "approved",
        "rejected",
        "received",
        "inspected",
        "repairing",
        "resolved",
        "refund_approved",
        "refunded",
        "closed",
      ],
    },
    version: integer,
    reason: str,
    evidence: { type: "array", items: str },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { orderItemId: uuid, quantity: integer, serial: str },
      },
    },
    refundAmount: { type: "integer", minimum: 0 },
    policySnapshot: { type: "object" },
    history: { type: "array", items: { type: "object" } },
    receipts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: uuid,
          balanceId: uuid,
          quantity: integer,
          disposition: {
            enum: ["inspection", "saleable", "damaged", "customer"],
          },
        },
      },
    },
  },
};
const session = [{ LocalSession: [] }, { ProductionSession: [] }],
  owner = [...session, { GuestOrderAccess: [] }];
function endpoint(
  path,
  method,
  summary,
  {
    permission,
    body,
    output,
    publicRoute = false,
    customer = false,
    key = false,
    created = false,
    description = "",
    query = [],
  } = {},
) {
  const mutation = method !== "get",
    parameters = [];
  for (const match of path.matchAll(/\{([^}]+)\}/g))
    parameters.push({
      name: match[1],
      in: "path",
      required: true,
      schema: uuid,
    });
  if (mutation && !publicRoute)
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
  const operation = {
    operationId: "phase7" + method + path.replace(/[^A-Za-z0-9]/g, ""),
    summary,
    description:
      (permission ? "Permission: " + permission + ". " : "") + description,
    security: publicRoute ? [] : customer ? owner : session,
    parameters,
    responses: {
      [created ? "201" : "200"]: {
        description:
          "Success. Monetary values are integer VND; dates are ISO UTC.",
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["data"],
              properties: {
                data: output ? ref(output) : {},
                meta: { type: "object" },
              },
            },
          },
        },
      },
      ...Object.fromEntries(
        [401, 403, 404, 409, 422, 429, 503].map((code) => [
          code,
          {
            description: {
              401: "Unauthenticated",
              403: "Permission/CSRF denied",
              404: "Missing or not owned",
              409: "Version/state/idempotency conflict",
              422: "Invalid request",
              429: "Rate limited",
              503: "Business/carrier policy not configured",
            }[code],
            content: { "application/json": { schema: ref("ErrorEnvelope") } },
          },
        ]),
      ),
    },
  };
  if (body)
    operation.requestBody = {
      required: true,
      content: { "application/json": { schema: ref(body) } },
    };
  spec.paths[path] ||= {};
  spec.paths[path][method] = operation;
  return operation;
}
endpoint(
  "/fulfillment-policy",
  "get",
  "Published shipping and after-sales terms",
  {
    publicRoute: true,
    description:
      "Returns only carrier, handlingDays, returnDays and terms. Does not expose pickup details.",
  },
);
for (const [path, name] of [
  ["/admin/fulfillment-policy", "FulfillmentPolicyInput"],
  ["/admin/checkout-policy", "CheckoutPolicyInput"],
]) {
  endpoint(path, "get", "Read merchant policy", {
    permission: "shipping.configure",
  });
  const put = endpoint(path, "put", "Replace approved merchant policy", {
    permission: "shipping.configure",
    body: name,
    description:
      "No automatic business defaults; testOnly policies refused outside test. Fulfillment uses expectedVersion; checkout needs a different configuration.version each update.",
  });
  if (path.includes("checkout"))
    put.parameters.push({
      name: "If-Match",
      in: "header",
      required: true,
      schema: str,
      description: "Current configuration.version, or new when absent.",
    });
}
endpoint(
  "/admin/orders/{id}/shipments",
  "post",
  "Prepare unique Viettel Post shipment",
  {
    permission: "shipping.write",
    body: "ShipmentInput",
    output: "ShipmentView",
    key: true,
    created: true,
    description:
      "Requires packing order and matching order version. Persists a request snapshot; this action does not call carrier.",
  },
);
endpoint(
  "/admin/orders/{id}/fulfillment",
  "get",
  "Order shipments, reservations and serials",
  { permission: "orders.read" },
);
const pagination = [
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
  { name: "status", in: "query", schema: str },
];
endpoint("/admin/shipments", "get", "Shipment and delivery exception queue", {
  permission: "orders.read",
  query: pagination,
});
endpoint(
  "/admin/shipments/{id}/actions",
  "post",
  "Submit/cancel carrier request or record verified manual evidence",
  {
    permission: "shipping.write",
    body: "ShipmentActionInput",
    output: "ShipmentView",
    key: true,
    description:
      "submit/cancel persist intent before outbound I/O. Timeout/crash is unknown/submitting/cancelling and cannot automatically retry. attach requires trackingNumber and reference; event requires status and reference. Body expectedVersion is the shipment version. Physical warehouse dispatch remains separate; successful delivery never collects money.",
  },
);
endpoint(
  "/admin/orders/{id}/serials",
  "post",
  "Register a unique device serial against allocated SKU",
  {
    permission: "inventory.adjust",
    body: "SerialInput",
    key: true,
    created: true,
  },
);
endpoint(
  "/orders/{id}/after-sales",
  "get",
  "Customer shipment, serial and case history",
  {
    customer: true,
    description:
      "Account owner or verified guest grant. Customer view omits requestSnapshot, staff IDs, warehouse receipts and internal cash evidence.",
  },
);
endpoint(
  "/orders/{id}/service-cases",
  "post",
  "Request a return or warranty case",
  {
    customer: true,
    body: "ServiceCaseInput",
    output: "ServiceCaseView",
    key: true,
    created: true,
    description:
      "Completed order, owned items, quantity/window/warranty checks. Immutable purchase terms for new orders; legacy orders require policy review.",
  },
);
spec.components.schemas.DeliveryReturnInput = {
  type: "object",
  additionalProperties: false,
  required: ["expectedVersion", "reason"],
  properties: {
    expectedVersion: { type: "integer", minimum: 1 },
    reason: { type: "string", minLength: 1, maxLength: 1000 },
  },
};
endpoint(
  "/admin/orders/{id}/delivery-return",
  "post",
  "Open receiving case for carrier-returned goods",
  {
    permission: "support.write",
    body: "DeliveryReturnInput",
    output: "ServiceCaseView",
    key: true,
    created: true,
  },
);
endpoint("/admin/service-cases", "get", "Paginated after-sales queue", {
  permission: "support.read",
  query: [...pagination, { name: "orderId", in: "query", schema: uuid }],
});
endpoint(
  "/admin/service-cases/{id}",
  "get",
  "Read full service case and stock allocations",
  { permission: "support.read", output: "ServiceCaseView" },
);
endpoint(
  "/admin/service-cases/{id}/actions",
  "post",
  "Receive, inspect, repair, resolve, approve refund or close",
  {
    permission:
      "Action-dependent: inventory.adjust for receive/inspect; returns.approve for approve_refund; support.write otherwise; replacement also inventory.adjust",
    body: "ServiceCaseActionInput",
    output: "ServiceCaseView",
    key: true,
    description:
      "Receive exact physical SKU allocations into inspection, without replenishing saleable stock. Inspect saleable creates one restock movement; warranty items remain customer-owned. Approve refund cannot exceed item price or uncommitted collected cash; close requires handover reference and settled refund when applicable.",
  },
);
endpoint(
  "/webhooks/viettelpost",
  "post",
  "Persist authenticated carrier webhook inbox and acknowledge",
  {
    publicRoute: true,
    body: "CarrierWebhookInput",
    description:
      "Shared TOKEN comparison against VTP_WEBHOOK_SECRET, independent from browser Origin/CSRF. Max 32KB. Minimal data only stored, TOKEN discarded. Async processing: npm run shipping:process-webhooks. Status ACK shape differs from data envelope.",
  },
);
spec.paths["/webhooks/viettelpost"].post.responses[200] = {
  description: "Durably stored or duplicate",
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["status", "error", "message"],
        properties: {
          status: { const: 200 },
          error: { const: false },
          message: { const: "OK" },
        },
      },
    },
  },
};
spec.paths["/admin/orders/{id}/cash-events"].post.description +=
  " Phase 7: optional serviceCaseId must match a refund_approved case and exact amount; approved refunds reserve the remaining balance. Optional remittance on cod_collection verifies delivered shipment and carrierFee + netRemitted = gross amount; persisted separately. Does not transfer money.";
fs.mkdirSync("docs/phase-7", { recursive: true });
fs.writeFileSync(
  "docs/phase-7/openapi.json",
  JSON.stringify(spec, null, 2) + "\n",
);
console.log("Phase 7 OpenAPI paths: " + Object.keys(spec.paths).length);
