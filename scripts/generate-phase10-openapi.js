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
fs.mkdirSync("docs/phase-10", { recursive: true });
fs.writeFileSync(
  "docs/phase-10/openapi.json",
  JSON.stringify(spec, null, 2) + "\n",
);
console.log(
  "Phase 10 OpenAPI generated: " + Object.keys(spec.paths).length + " paths.",
);
