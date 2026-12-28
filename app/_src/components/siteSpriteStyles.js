'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import DeferredStylesheet from './deferredStylesheet';
import { fetchLiveSpritesheetVersionOnce } from '../utils/items/spritesheetMap';

// Routes that render item/charm/buff sprites. Every other page skips the
// sprite stylesheets entirely instead of downloading and parsing them.
const SPRITE_ROUTE_PREFIXES = ['/items', '/builder', '/b', '/builds', '/compare', '/custom-items', '/database', '/u'];

function usesSpriteStyles(pathname) {
    const path = String(pathname || '/').replace(/^\/sts(?=\/|$)/, '') || '/';
    return SPRITE_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
}

export default function SiteSpriteStyles({ version = '' } = {}) {
    const pathname = usePathname();
    const spriteStyles = usesSpriteStyles(pathname);
    const [liveVersion, setLiveVersion] = useState(version);

    // Keep the server-rendered version in sync if the layout is re-rendered,
    // and watch for uploads changing the spritesheet version while this tab is
    // open so CSS/sheet URLs switch immediately.
    useEffect(() => {
        setLiveVersion(version);
    }, [version]);

    useEffect(() => {
        if (!spriteStyles) return undefined;
        let cancelled = false;
        const applyVersion = (next) => {
            const value = String(next || '');
            if (!value) return;
            setLiveVersion((current) => (current === value ? current : value));
            const meta = document.querySelector('meta[name="sts-spritesheet-version"]');
            if (meta) meta.setAttribute('content', value);
        };
        const onVersionEvent = (event) => applyVersion(event?.detail);
        window.addEventListener('sts-spritesheet-version-change', onVersionEvent);
        // One check on page load; no polling or focus refresh afterwards.
        fetchLiveSpritesheetVersionOnce().then((live) => {
            if (!cancelled && live) applyVersion(live);
        });
        return () => {
            cancelled = true;
            window.removeEventListener('sts-spritesheet-version-change', onVersionEvent);
        };
    }, [spriteStyles]);

    if (!spriteStyles) return null;

    const activeVersion = liveVersion || version;
    const suffix = activeVersion ? `?v=${encodeURIComponent(activeVersion)}` : '';

    return (
        <>
            <link rel="stylesheet" href="/spritesheets/_minecraft.css" precedence="default" />
            <DeferredStylesheet href={`/spritesheets/_itemsheet.css${suffix}`} immediate />
            <DeferredStylesheet href={`/spritesheets/_itemsheet-anim.css${suffix}`} />
            <link rel="stylesheet" href="/spritesheets/_charmsheet.css" precedence="default" />
        </>
    );
}
