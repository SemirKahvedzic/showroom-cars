import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    // Large immutable 3D assets: let the CDN/browser cache them aggressively.
    const longCache = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];
    return [
      { source: '/models/:path*', headers: longCache },
      { source: '/textures/:path*', headers: longCache },
      { source: '/hdri/:path*', headers: longCache },
      { source: '/draco/:path*', headers: longCache },
    ];
  },
};

export default nextConfig;
