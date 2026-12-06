import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@astrodev/ui', '@astrodev/types', '@astrodev/utils', '@astrodev/config'],
};

export default nextConfig;
