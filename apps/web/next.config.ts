import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@pollinate/engine", "@pollinate/db", "@pollinate/auth", "@pollinate/surveys"],
  poweredByHeader: false,
};

export default nextConfig;
