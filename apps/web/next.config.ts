import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@dhruv/ui", "@dhruv/skyline", "@dhruv/city", "@dhruv/globe"],
  reactStrictMode: true,
};

export default nextConfig;
