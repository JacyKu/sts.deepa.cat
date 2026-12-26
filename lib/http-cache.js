// Shared helpers for public HTTP cache headers.
//
// Cloudflare honours CDN-Cache-Control / Cloudflare-CDN-Cache-Control separately
// from the browser Cache-Control, so public responses can stay cached at the
// edge while browsers revalidate (or stay immutable when the URL is versioned).
export function withEdgeCacheHeaders(headers = {}) {
    const next = { ...headers };
    const cacheControl = next['Cache-Control'] ?? next['cache-control'];
    if (cacheControl && /\bpublic\b/i.test(cacheControl) && !/\b(private|no-store)\b/i.test(cacheControl)) {
        if (!next['CDN-Cache-Control']) next['CDN-Cache-Control'] = cacheControl;
        if (!next['Cloudflare-CDN-Cache-Control']) next['Cloudflare-CDN-Cache-Control'] = cacheControl;
    }
    return next;
}

export function publicCacheHeaders(browserCacheControl, edgeCacheControl = browserCacheControl) {
    const headers = { 'Cache-Control': browserCacheControl };
    if (edgeCacheControl) {
        headers['CDN-Cache-Control'] = edgeCacheControl;
        headers['Cloudflare-CDN-Cache-Control'] = edgeCacheControl;
    }
    return headers;
}
