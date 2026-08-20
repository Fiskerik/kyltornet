import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@kyltornet/core", "@kyltornet/db"]
};

export default nextConfig;
