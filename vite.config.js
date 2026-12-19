import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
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
