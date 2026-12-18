import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/catalog",
  outputDir: "./.backend-data/catalog-test-results",
  projects: [
    { name: "live-desktop", use: { viewport: { width: 1440, height: 1000 } } },
    { name: "live-mobile", use: { viewport: { width: 390, height: 844 } } },
  ],
  workers: 1,
  fullyParallel: false,
  timeout: 30000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5177",
    headless: true,
    trace: "retain-on-failure",
    ...(process.platform === "win32" ? { channel: "msedge" } : {}),
  },
  webServer: [
    {
      command: "node src/backend/server.js",
      url: "http://127.0.0.1:3103/api/v1/health/ready",
      reuseExistingServer: false,
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5177 --strictPort",
      url: "http://127.0.0.1:5177",
      reuseExistingServer: false,
    },
  ],
});
