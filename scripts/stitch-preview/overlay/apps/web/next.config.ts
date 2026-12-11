import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  experimental: { cpus: 2 },
  transpilePackages: [
    '@astrodev/ui',
    '@astrodev/types',
    '@astrodev/validations',
    '@astrodev/utils',
    '@astrodev/config',
  ],
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
};

export default nextConfig;
