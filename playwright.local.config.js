import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/local-stage",
  workers: 1,
  fullyParallel: false,
  timeout: 45000,
  outputDir: ".backend-data/local-acceptance-results",
  reporter: "list",
  use: {
    baseURL: "https://localhost:8443",
    ignoreHTTPSErrors: true,
    headless: true,
    trace: "retain-on-failure",
    ...(process.platform === "win32" ? { channel: "msedge" } : {}),
  },
  projects: [
    { name: "local-desktop", use: { viewport: { width: 1440, height: 1000 } } },
    { name: "local-mobile", use: { viewport: { width: 390, height: 844 } } },
  ],
});
