// Playwright (lane T4 QA). Runs against a server that is ALREADY running: the lanes share one dev
// server under a lock (docs/RIDE-RUN.md QA, decision #20), so this config never starts one.
//
//   BASE_URL=http://localhost:3117 npx playwright test
//
// Full Chromium in new-headless with the GPU (ANGLE/Metal on macOS) so the WebGL map really runs;
// PW_SWIFTSHADER=1 drops the GPU flags (slower, software WebGL) for machines without one.
import { defineConfig } from "@playwright/test"

const gpu = process.env.PW_SWIFTSHADER ? [] : ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"]

export default defineConfig({
  testDir: "tests",
  timeout: 240_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "node_modules/.cache/playwright-results", // git-ignored
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    // The site follows prefers-color-scheme on a first visit (C5); headless Chromium reports "light".
    // Tests run in the default (dark) look unless a spec sets colorScheme itself.
    colorScheme: "dark",
    viewport: { width: 1440, height: 900 },
    channel: "chromium",
    launchOptions: { args: gpu },
    trace: "off",
  },
})
