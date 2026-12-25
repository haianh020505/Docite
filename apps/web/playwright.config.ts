import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  retries: 0,
  use: { baseURL: "http://localhost:4173", locale: "vi-VN" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Its own outDir: this build points at the fake API and must never be served from dist/.
    command: "npx vite build --outDir node_modules/.e2e-dist && npx vite preview --outDir node_modules/.e2e-dist --port 4173 --strictPort",
    env: { VITE_API_BASE_URL: "http://localhost:4173" }, // same origin, so no CORS to fake
    url: "http://localhost:4173",
  },
});
