import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    // Keep normal development and isolated browser tests from sharing optimizer files on Windows.
    cacheDir: `node_modules/.vite-${env.VITE_DATA_SOURCE === "mock" ? "mock" : "api"}-${new URL(env.BACKEND_PROXY_TARGET || "http://127.0.0.1:3001").port || "default"}`,
    server: {
      port: 5173,
      strictPort: true,
      watch: {
        ignored: [
          "**/.backend-data/**",
          "**/test-results/**",
          "**/playwright-report/**",
        ],
      },
      proxy: {
        "/media": {
          target: env.BACKEND_PROXY_TARGET || "http://127.0.0.1:3001",
          changeOrigin: false,
        },
        "/api": {
          target: env.BACKEND_PROXY_TARGET || "http://127.0.0.1:3001",
          changeOrigin: false,
        },
      },
    },
    preview: {
      proxy: {
        "/media": {
          target: env.BACKEND_PROXY_TARGET || "http://127.0.0.1:3001",
          changeOrigin: false,
        },
        "/api": {
          target: env.BACKEND_PROXY_TARGET || "http://127.0.0.1:3001",
          changeOrigin: false,
        },
      },
    },
  };
});
