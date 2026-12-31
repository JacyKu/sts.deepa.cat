// Parses build import input into a raw builder token/legacy build string.
// Accepts:
// - current raw tokens (v1_..., z:...) and legacy query strings (m=...&o=...)
// - /builder/<token> URLs
// - old /builder/?build=<token> (or ?build=m=...&o=...) URLs
// - old /builder/?m=...&o=... URLs with the build directly in the query
export function parseBuildLinkInput(raw) {
    let str = String(raw || '').trim();
    if (!str) return null;
    try {
        if (/^https?:\/\//i.test(str) || str.startsWith('/')) {
            const url = new URL(str, 'https://placeholder.invalid');
            const pathname = url.pathname || '';
            const idx = pathname.toLowerCase().lastIndexOf('/builder');
            if (idx === -1) return null;
            const pathValue = decodeURIComponent(pathname.slice(idx + '/builder'.length))
                .replace(/^\/+|\/+$/g, '');
            const query = url.search ? url.search.slice(1) : '';
            if (pathValue) {
                str = pathValue;
            } else if (query) {
                const params = new URLSearchParams(query);
                const buildParam = params.get('build');
                if (buildParam !== null && buildParam !== '') {
                    // legacy query was spread across raw params (build=m=A&o=B style)
                    if (!(buildParam.includes('=') && buildParam.includes('&')) && query.includes('=')) {
                        str = query.replace(/^build=/, '');
                    } else {
                        str = buildParam;
                    }
                } else {
                    // old links put the build params directly in the URL query
                    str = query;
                }
            } else {
                str = '';
            }
        } else if (str.startsWith('?')) {
            str = str.slice(1);
        }

        if (str.includes('?build=') && !str.startsWith('m=') && !str.startsWith('cl=')) {
            const qIdx = str.indexOf('?');
            const paramStr = str.slice(qIdx + 1);
            const params = new URLSearchParams(paramStr);
            str = params.get('build') || '';
            if (!(str.includes('=') && str.includes('&')) && paramStr.includes('=')) {
                // legacy query was spread across raw params (build=m=A&o=B style)
                str = paramStr.replace(/^build=/, '');
            }
        }
        str = decodeURIComponent(str).trim();
    } catch (e) {
        return null;
    }
    const valid =
        str.startsWith('v1_') ||
        str.startsWith('z:') ||
        (str.includes('=') && str.includes('&'));
    return valid ? str : null;
}

// Saved-build short links (/b/<id> or /b/v<version>/<id>, bare or as a full
// URL) resolve to the database row id.
export function parseShortBuildLinkId(raw) {
    let str = String(raw || '').trim();
    try {
        str = decodeURIComponent(str);
    } catch (e) {
        return null;
    }
    const m = str.match(/(?:\/|^)b(?:\/v\d+)?\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/);
    return m ? m[1] : null;
}
