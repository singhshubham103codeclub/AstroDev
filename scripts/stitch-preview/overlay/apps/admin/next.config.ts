import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: "/admin",
  experimental: { cpus: 2 },
  transpilePackages: ['@astrodev/ui', '@astrodev/types', '@astrodev/utils', '@astrodev/config'],
};

export default nextConfig;
