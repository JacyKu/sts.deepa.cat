import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

// Short permanent deck link: /d/<id>. Always resolves to the deck's latest
// saved revision; the builder page handles canonicalising the revision query.
export default async function DeckPermalinkPage({ params, searchParams }) {
    const p = await params;
    const sp = (await searchParams) || {};
    const rawRevision = Array.isArray(sp.v) ? sp.v[0] : sp.v;
    const revision = /^\d+$/.test(String(rawRevision || '')) ? String(rawRevision) : null;
    const id = String(p.id || '').trim();
    if (!id) redirect('/runestones/builder');
    redirect(`/runestones/builder/${encodeURIComponent(id)}${revision ? `?v=${revision}` : ''}`);
}
