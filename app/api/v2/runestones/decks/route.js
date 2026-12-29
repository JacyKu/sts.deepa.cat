import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { saveArchivedDeck, searchArchivedDecks } from '../../../../../lib/runestone-archive';
import { bodyTooLarge, tooLargeJson } from '../../../../../lib/request-guards';

export const dynamic = 'force-dynamic';

function timingSafeEqualStr(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function botAuthError(request) {
    const expected = process.env.STS_BOT_API_KEY;
    if (!expected) {
        return NextResponse.json({ error: 'not configured' }, { status: 503 });
    }
    const auth = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!auth || !timingSafeEqualStr(auth, expected)) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    return null;
}

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q') || '';
    const limit = Number(searchParams.get('limit')) || 25;
    const decks = searchArchivedDecks(query, limit);
    return NextResponse.json({ decks });
}

export async function POST(request) {
    const authError = botAuthError(request);
    if (authError) return authError;

    let body;
    try {
        if (bodyTooLarge(request)) return tooLargeJson();
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }

    const name = String(body?.name || '').trim();
    const bossId = Number(body?.bossId);
    const bossName = String(body?.bossName || '').trim();
    const importString = String(body?.importString || '').trim();
    const notes = String(body?.notes || '').trim();
    const cards = body?.cards && typeof body.cards === 'object' ? body.cards : {};
    const authorId = body?.authorId != null ? String(body.authorId) : null;
    const authorName = String(body?.authorName || '').trim();

    if (!name || name.length > 100) {
        return NextResponse.json({ error: 'Deck name is required (max 100 characters).' }, { status: 400 });
    }
    if (!Number.isInteger(bossId) || bossId <= 0) {
        return NextResponse.json({ error: 'A valid boss card ID is required.' }, { status: 400 });
    }
    if (!bossName) {
        return NextResponse.json({ error: 'A boss card name is required.' }, { status: 400 });
    }
    if (!importString || importString.length > 6000) {
        return NextResponse.json({ error: 'A valid import string is required.' }, { status: 400 });
    }
    if (notes.length > 1000) {
        return NextResponse.json({ error: 'Notes must be 1000 characters or fewer.' }, { status: 400 });
    }

    const deck = saveArchivedDeck({
        name,
        bossId,
        bossName,
        importString,
        cards,
        notes,
        authorId,
        authorName,
    });
    return NextResponse.json({ ok: true, deck });
}
