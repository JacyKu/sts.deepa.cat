import { NextResponse } from 'next/server';

const EFFECTS_URL = 'https://api.playmonumenta.com/zenith_charm_effects';
const JOB_PATH_RE = /^jobs\/[A-Za-z0-9_-]{1,128}(\/result)?$/;

function isAllowedPath(path) {
    const joined = path.join('/');
    if (joined === 'health' || joined === 'algorithms') return true;
    if (joined === 'jobs/evaluate' || joined === 'jobs/compare') return true;
    return JOB_PATH_RE.test(joined);
}

function copyHeaders(upstream) {
    const headers = new Headers();
    for (const name of ['content-type', 'location', 'retry-after', 'cache-control']) {
        const value = upstream.headers.get(name);
        if (value) headers.set(name, value);
    }
    return headers;
}

async function getEffects() {
    const response = await fetch(EFFECTS_URL, {
        headers: { Accept: 'application/json', 'User-Agent': 'SpareTheSympathy/2.0 charm-eval' },
        next: { revalidate: 3600 },
    });
    if (!response.ok) {
        return NextResponse.json({ error: 'Unable to load charm effect metadata.' }, { status: 502 });
    }
    const body = await response.text();
    return new NextResponse(body, {
        status: 200,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        },
    });
}

async function proxy(request, path) {
    const base = (process.env.CHARM_EVAL_AGENT_URL || process.env.AGENT_URL || '').trim().replace(/\/+$/, '');
    const token = (process.env.CHARM_EVAL_AGENT_TOKEN || process.env.AGENT_TOKEN || '').trim();
    if (!base || !token) {
        return NextResponse.json({ error: 'Charm evaluation is not configured.' }, { status: 503 });
    }

    const joined = path.join('/');
    const target = new URL(`${base}/charm-eval/${joined}`);
    target.search = new URL(request.url).search;

    const init = {
        method: request.method,
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
        },
        signal: AbortSignal.timeout(60000),
        cache: 'no-store',
    };

    if (request.method === 'POST') {
        const body = await request.text();
        init.headers['Content-Type'] = request.headers.get('content-type') || 'application/json';
        init.body = body;
    }

    try {
        const upstream = await fetch(target, init);
        const buffer = await upstream.arrayBuffer();
        return new NextResponse(buffer, {
            status: upstream.status,
            headers: copyHeaders(upstream),
        });
    } catch (error) {
        const timeout = error?.name === 'TimeoutError';
        return NextResponse.json(
            { error: timeout ? 'Charm evaluation timed out.' : 'Charm evaluation service is unavailable.' },
            { status: timeout ? 504 : 502 }
        );
    }
}

async function handle(request, params) {
    const { path = [] } = await params;
    const joined = path.join('/');

    if (joined === 'effects') {
        if (request.method !== 'GET') {
            return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
        }
        try {
            return await getEffects();
        } catch {
            return NextResponse.json({ error: 'Unable to load charm effect metadata.' }, { status: 502 });
        }
    }

    if (!isAllowedPath(path)) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (request.method !== 'GET' && request.method !== 'POST') {
        return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
    }
    return proxy(request, path);
}

export async function GET(request, context) {
    return handle(request, context.params);
}

export async function POST(request, context) {
    return handle(request, context.params);
}
