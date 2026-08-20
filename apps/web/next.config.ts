import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@kyltornet/core", "@kyltornet/db", "@kyltornet/scanner", "@kyltornet/sources"]
};

export default nextConfig;
