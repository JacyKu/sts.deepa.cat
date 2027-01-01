/** @type {import('next').NextConfig} */
const rawAssetPrefix = (process.env.STS_ASSET_PREFIX || '').trim();
const assetPrefix = rawAssetPrefix
    ? `/${rawAssetPrefix.replace(/^\/+|\/+$/g, '')}`
    : '';

const nextConfig = {
    poweredByHeader: false,
    serverExternalPackages: ['better-sqlite3', 'sharp'],
    transpilePackages: ['@deepa/shared'],
    ...(assetPrefix ? { assetPrefix } : {}),
    experimental: {
        proxyClientMaxBodySize: 90 * 1024 * 1024,
    },
    async rewrites() {
        if (!assetPrefix) return [];
        return [
            {
                source: `${assetPrefix}/_next/static/:path*`,
                destination: '/_next/static/:path*',
            },
        ];
    },
    async redirects() {
        return [
            { source: '/cards', destination: '/runestones', permanent: true },
            { source: '/cards/deck', destination: '/runestones/builder', permanent: true },
            { source: '/cards/deck/:id', destination: '/runestones/builder/:id', permanent: true },
            { source: '/runestones/deck', destination: '/runestones/builder', permanent: true },
            { source: '/runestones/deck/:id', destination: '/runestones/builder/:id', permanent: true },
        ];
    },
    async headers() {
        const staticAssetSources = ['/_next/static/:path*'];
        if (assetPrefix) staticAssetSources.push(`${assetPrefix}/_next/static/:path*`);
        return [
            {
                source: '/(.*)',
                headers: [
                    { key: 'X-Content-Type-Options', value: 'nosniff' },
                    { key: 'X-Frame-Options', value: 'DENY' },
                    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
                    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
                    // The full Content-Security-Policy (with a per-request script
                    // nonce) is set in proxy.js so it can vary per request.
                    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
                    { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
                ],
            },
            // Build output and favicon assets: immutable/hashed files can be
            // cached aggressively in browsers and at the Cloudflare edge.
            ...staticAssetSources.map((source) => ({
                source,
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=31536000, immutable' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=31536000, immutable' },
                ],
            })),
            {
                source: '/favicon/:path*',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                ],
            },
            {
                source: '/items/:path*',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=300, stale-while-revalidate=86400' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=300, stale-while-revalidate=86400' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=300, stale-while-revalidate=86400' },
                ],
            },
            // Versionless static artwork: let browsers and Cloudflare keep it
            // for a long time with background revalidation instead of
            // re-downloading the ~18 MB card-art set on each visit.
            {
                source: '/runestone-cards/:path*',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                ],
            },
            {
                source: '/spritesheets/:path*',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
                ],
            },
            {
                source: '/fonts/:path*',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=31536000, immutable' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=31536000, immutable' },
                ],
            },
            {
                source: '/images/:path*',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                    { key: 'CDN-Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                    { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
                ],
            },
        ];
    },
};

module.exports = nextConfig;
