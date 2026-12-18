import fs from "node:fs";
import { z } from "zod";
import {
  compatibilitySchema,
  buildInput,
  saveBuildInput,
  contentInput,
  bannerInput,
  dealInput,
  mutationSchema,
} from "../src/backend/validators/experience.js";
import { emailConfigSchema } from "../src/backend/services/email-service.js";
const spec = JSON.parse(fs.readFileSync("docs/phase-8/openapi.json", "utf8"));
spec.info.version = "0.8.0";
spec.info.description =
  "Application through Phase 9: structured desktop Build PC with tri-state compatibility, atomic cart import, account saved builds and revocable bearer share links; verified-purchase moderated reviews, favorites, comparisons, plain-text content, banner/deal CMS, search suggestions, recommendations from fulfilled sales; disabled-by-default Resend settings and durable encrypted delivery queue. Real merchant email acceptance remains pending.";
const schemas = {
  BuildInput: buildInput,
  SaveBuildInput: saveBuildInput,
  CompatibilityProfile: compatibilitySchema,
  ContentInput: mutationSchema(contentInput),
  BannerInput: mutationSchema(bannerInput),
  DealInput: mutationSchema(dealInput),
  EmailConfiguration: emailConfigSchema.omit({ enabledSince: true }),
};
for (const [name, schema] of Object.entries(schemas))
  spec.components.schemas[name] = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
  });
const obj = (properties, required = Object.keys(properties)) => ({
    type: "object",
    properties,
    required,
    additionalProperties: false,
  }),
  str = { type: "string" },
  uuid = { type: "string", format: "uuid" },
  int = { type: "integer" },
  bool = { type: "boolean" },
  ref = (name) => ({ $ref: "#/components/schemas/" + name });
spec.components.schemas.BuildCartInput = obj(
  {
    selection: z.toJSONSchema(buildInput, { io: "input" }).properties.selection,
    expectedVersion: { type: "integer", minimum: 1 },
    acceptUnknown: bool,
  },
  ["selection", "expectedVersion"],
);
spec.components.schemas.BuildSharingInput = obj({
  shared: bool,
  expectedVersion: { type: "integer", minimum: 1 },
});
spec.components.schemas.CompatibilityInput = obj({
  compatibility: { anyOf: [ref("CompatibilityProfile"), { type: "null" }] },
  expectedVersion: { type: "integer", minimum: 1 },
  reason: { type: "string", minLength: 3, maxLength: 300 },
});
spec.components.schemas.EmailSettingsInput = obj(
  {
    configuration: ref("EmailConfiguration"),
    apiKey: { type: "string", minLength: 16, maxLength: 500, writeOnly: true },
    expectedVersion: { type: "integer", minimum: 0 },
    reason: { type: "string", minLength: 3, maxLength: 300 },
  },
  ["configuration", "expectedVersion", "reason"],
);
spec.components.schemas.ReviewInput = obj({
  orderItemId: uuid,
  rating: { type: "integer", minimum: 1, maximum: 5 },
  body: { type: "string", minLength: 10, maxLength: 3000 },
});
spec.components.schemas.ReviewModerationInput = obj({
  status: { type: "string", enum: ["approved", "hidden"] },
  expectedVersion: { type: "integer", minimum: 1 },
  reason: { type: "string", minLength: 3, maxLength: 300 },
});
spec.components.schemas.CompareInput = obj({
  slugs: {
    type: "array",
    items: { type: "string", maxLength: 350 },
    minItems: 1,
    maxItems: 4,
    uniqueItems: true,
  },
});
const endpoints = [
  [
    "get",
    "/builds/options",
    null,
    "Public saleable component options: slot required, optional q/page; 30 per page.",
  ],
  [
    "post",
    "/builds/validate",
    "BuildInput",
    "Public read-only structured validation: compatible/incompatible/unknown, checks, current item prices, availability and total.",
  ],
  [
    "post",
    "/builds/cart",
    "BuildCartInput",
    "CSRF/session required; atomic all-or-nothing append to cart with expected version; revalidates profiles/price/stock and requires consent for unknown. Incompatible rejected.",
  ],
  ["get", "/builds", null, "Account only; paginated private builds."],
  [
    "post",
    "/builds",
    "SaveBuildInput",
    "Account+CSRF; maximum 100 builds, shared=false default; returns cryptographically random shareToken only if requested.",
  ],
  [
    "patch",
    "/builds/{id}/sharing",
    "BuildSharingInput",
    "Owner+CSRF+version; rotates bearer token when enabling; immediately revokes when disabling.",
  ],
  ["delete", "/builds/{id}", null, "Account owner+CSRF; idempotent removal."],
  [
    "get",
    "/builds/shared/{token}",
    null,
    "Public bearer share link; name and selection only, no owner identifiers; 404 after revoke. Revalidate selection before displaying price.",
  ],
  [
    "put",
    "/admin/skus/{id}/compatibility",
    "CompatibilityInput",
    "catalog.write+CSRF+version; stocked SKU only, audit and bump product version. Null removes profile.",
  ],
  ["get", "/favorites", null, "Authenticated account only, paginated."],
  [
    "put",
    "/favorites/{id}",
    null,
    "Authenticated+CSRF, body {}, product UUID; idempotent, maximum 500.",
  ],
  [
    "delete",
    "/favorites/{id}",
    null,
    "Authenticated owner+CSRF; removes favorite product UUID.",
  ],
  [
    "post",
    "/compare",
    "CompareInput",
    "Public, maximum four distinct public product slugs with all active variants and specs.",
  ],
  [
    "get",
    "/products/{slug}/reviews",
    null,
    "Public approved reviews only; verifiedPurchase=true, averageRating and pagination metadata; no buyer/order identifiers.",
  ],
  [
    "get",
    "/reviews/eligible",
    null,
    "Authenticated; query productId UUID; up to 100 completed owned order lines not previously reviewed.",
  ],
  [
    "post",
    "/reviews",
    "ReviewInput",
    "Authenticated+CSRF; completed owned order line required, unique review per line; pending moderation.",
  ],
  ["get", "/admin/reviews", null, "content.write; paginated moderation queue."],
  [
    "patch",
    "/admin/reviews/{id}",
    "ReviewModerationInput",
    "content.write+CSRF+version; approve or hide with reason and audit.",
  ],
  [
    "get",
    "/content",
    null,
    "Public active and publishedAt<=now; kind article/policy and pagination. Summary only.",
  ],
  [
    "get",
    "/content/{slug}",
    null,
    "Public published plain-text content; consumers must not render body as HTML.",
  ],
  [
    "get",
    "/search/suggestions",
    null,
    "Public q 2..150 chars, accent-insensitive catalog lookup, maximum 6 public product summaries.",
  ],
  [
    "get",
    "/recommendations",
    null,
    "Public, up to 8 visible products ranked by completed order quantities within 90 days; empty when no sales evidence.",
  ],
  [
    "get",
    "/admin/email-settings",
    null,
    "email.configure (owner default), public configuration and credential-presence flag only.",
  ],
  [
    "put",
    "/admin/email-settings",
    "EmailSettingsInput",
    "email.configure+CSRF+expectedVersion, API key encrypted and write-only. EnabledSince set by server on activation. Disabled by default; no historical outbox backfill.",
  ],
  [
    "get",
    "/admin/email-deliveries",
    null,
    "email.configure only; delivery status metadata, no recipient/body/key. sent means accepted by provider, not delivered. unknown needs external reconciliation.",
  ],
];
for (const [path, input] of [
  ["content", "ContentInput"],
  ["banners", "BannerInput"],
  ["deals", "DealInput"],
])
  endpoints.push(
    [
      "get",
      "/admin/" + path,
      null,
      "content.write; q/page/pageSize, drafts included.",
    ],
    [
      "post",
      "/admin/" + path,
      input,
      "content.write+CSRF; audited creation. Registered media only for banner; deal product references must exist.",
    ],
    [
      "patch",
      "/admin/" + path + "/{id}",
      input,
      "content.write+CSRF+expectedVersion; audited full edit. active=false archives; content publishedAt and optional banner/deal windows control visibility.",
    ],
  );
for (const [method, path, input, description] of endpoints) {
  const parameters = [...path.matchAll(/\{(.*?)\}/g)].map((m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: m[1] === "id" ? uuid : str,
  }));
  if (
    ["get"].includes(method) &&
    [
      "/builds",
      "/favorites",
      "/admin/reviews",
      "/content",
      "/admin/content",
      "/admin/banners",
      "/admin/deals",
      "/admin/email-deliveries",
      "/products/{slug}/reviews",
    ].includes(path)
  )
    parameters.push(
      ...["page", "pageSize"].map((name) => ({
        name,
        in: "query",
        schema: {
          type: "integer",
          minimum: 1,
          maximum: name === "pageSize" ? 100 : 1000000,
        },
      })),
    );
  const operation = {
    operationId: "phase9_" + method + "_" + path.replace(/[^a-zA-Z0-9]+/g, "_"),
    summary: description,
    parameters,
    responses: {
      200: {
        description:
          "Success JSON envelope {data, meta?}; POST creations return 201.",
      },
      400: { description: "Invalid request" },
      401: { description: "Authentication required" },
      403: { description: "Permission or CSRF rejected" },
      404: { description: "Missing or private resource" },
      409: {
        description: "Version, stock, ownership or compatibility conflict",
      },
      422: { description: "Strict validation failure" },
    },
  };
  const privateRoute =
    path.startsWith("/admin/") ||
    path.startsWith("/favorites") ||
    path.startsWith("/reviews") ||
    path === "/builds" ||
    path === "/builds/{id}" ||
    path === "/builds/{id}/sharing" ||
    path === "/builds/cart";
  if (privateRoute)
    operation.security = [{ LocalSession: [] }, { ProductionSession: [] }];
  if (privateRoute && method !== "get")
    parameters.push({
      name: "X-CSRF-Token",
      in: "header",
      required: true,
      schema: { type: "string" },
    });
  if (input)
    operation.requestBody = {
      required: true,
      content: { "application/json": { schema: ref(input) } },
    };
  if (
    method === "post" &&
    [
      "/builds",
      "/reviews",
      "/admin/content",
      "/admin/banners",
      "/admin/deals",
    ].includes(path)
  )
    operation.responses["201"] = { description: "Created {data}" };
  spec.paths[path] ||= {};
  spec.paths[path][method] = operation;
}
spec.components.schemas.BuildValidationView = {
  type: "object",
  required: ["status", "checks", "items", "total", "canAdd", "disclaimer"],
  properties: {
    status: { type: "string", enum: ["compatible", "incompatible", "unknown"] },
    checks: {
      type: "array",
      items: obj({
        code: str,
        status: {
          type: "string",
          enum: ["compatible", "incompatible", "unknown"],
        },
        reason: str,
      }),
    },
    items: {
      type: "array",
      items: obj({
        slot: str,
        skuId: uuid,
        name: str,
        slug: str,
        price: { type: "integer", minimum: 0 },
        availability: {
          type: "string",
          enum: ["in_stock", "out_of_stock", "unavailable"],
        },
        maxPurchasableQuantity: { type: "integer", minimum: 0, maximum: 99 },
        compatibility: ref("CompatibilityProfile"),
      }),
    },
    total: { type: "integer", minimum: 0 },
    canAdd: bool,
    disclaimer: str,
  },
};
spec.paths["/builds/validate"].post.responses["200"].content = {
  "application/json": { schema: obj({ data: ref("BuildValidationView") }) },
};
for (const [path, params] of Object.entries({
  "/builds/options": [
    [
      "slot",
      true,
      {
        type: "string",
        enum: [
          "cpu",
          "mainboard",
          "ram",
          "gpu",
          "case",
          "psu",
          "storage",
          "cooler",
        ],
      },
    ],
    ["q", false, { type: "string", maxLength: 150 }],
    ["page", false, { type: "integer", minimum: 1, maximum: 100000 }],
  ],
  "/search/suggestions": [
    ["q", true, { type: "string", minLength: 2, maxLength: 150 }],
  ],
  "/reviews/eligible": [["productId", true, uuid]],
  "/content": [
    ["kind", false, { type: "string", enum: ["article", "policy"] }],
  ],
}))
  spec.paths[path].get.parameters.push(
    ...params.map(([name, required, schema]) => ({
      name,
      in: "query",
      required,
      schema,
    })),
  );
fs.mkdirSync("docs/phase-9", { recursive: true });
fs.writeFileSync(
  "docs/phase-9/openapi.json",
  JSON.stringify(spec, null, 2) + "\n",
);
console.log(
  "Phase 9 OpenAPI generated: " + Object.keys(spec.paths).length + " paths.",
);
