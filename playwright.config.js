import { defineConfig } from "@playwright/test";
const edge = process.platform === "win32" ? { channel: "msedge" } : {};
export default defineConfig({
  testDir: "./tests/frontend",
  timeout: 30000,
  fullyParallel: true,
  workers: 2,
  reporter: "list",
  use: { headless: true, trace: "retain-on-failure", ...edge },
  webServer: [
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5175 --strictPort",
      url: "http://127.0.0.1:5175",
      env: { VITE_DATA_SOURCE: "mock" },
      reuseExistingServer: false,
    },
    {
      command: "npm run preview -- --host 127.0.0.1 --port 4175 --strictPort",
      url: "http://127.0.0.1:4175",
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: "desktop",
      testMatch: "preview.spec.js",
      use: {
        baseURL: "http://127.0.0.1:5175",
        viewport: { width: 1440, height: 1000 },
      },
    },
    {
      name: "mobile",
      testMatch: "preview.spec.js",
      use: {
        baseURL: "http://127.0.0.1:5175",
        viewport: { width: 390, height: 844 },
      },
    },
    {
      name: "api-production",
      testMatch: [
        "api.spec.js",
        "cart-card.spec.js",
        "account-password.spec.js",
        "checkout-payment.spec.js",
        "admin-workspace.spec.js",
        "role-workspaces.spec.js",
        "customer-access.spec.js",
        "order-isolation.spec.js",
        "tet-offer.spec.js",
        "home-carousel.spec.js",
        "build-configurator.spec.js",
        "theme.spec.js",
        "pc-advisor.spec.js",
        "build-quote.spec.js",
        "upgrade-advice.spec.js",
      ],
      use: {
        baseURL: "http://127.0.0.1:4175",
        viewport: { width: 1440, height: 1000 },
      },
    },
    {
      name: "admin-mobile",
      testMatch: [
        "admin-workspace.spec.js",
        "role-workspaces.spec.js",
        "customer-access.spec.js",
        "order-isolation.spec.js",
        "tet-offer.spec.js",
        "home-carousel.spec.js",
        "build-configurator.spec.js",
        "theme.spec.js",
        "pc-advisor.spec.js",
        "build-quote.spec.js",
        "upgrade-advice.spec.js",
      ],
      use: {
        baseURL: "http://127.0.0.1:4175",
        viewport: { width: 390, height: 844 },
      },
    },
  ],
});
