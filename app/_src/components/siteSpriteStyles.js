'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import DeferredStylesheet from './deferredStylesheet';
import { fetchLiveSpritesheetVersion } from '../utils/items/spritesheetMap';

// Routes that render item/charm/buff sprites. Every other page skips the
// sprite stylesheets entirely instead of downloading and parsing them.
const SPRITE_ROUTE_PREFIXES = ['/items', '/builder', '/b', '/builds', '/compare', '/custom-items', '/database', '/u'];

function usesSpriteStyles(pathname) {
    const path = String(pathname || '/').replace(/^\/sts(?=\/|$)/, '') || '/';
    return SPRITE_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
}

export default function SiteSpriteStyles({ version = '' } = {}) {
    const pathname = usePathname();
    const [liveVersion, setLiveVersion] = useState(version);

    // Keep the server-rendered version in sync if the layout is re-rendered,
    // and watch for uploads changing the spritesheet version while this tab is
    // open so CSS/sheet URLs switch immediately.
    useEffect(() => {
        setLiveVersion(version);
    }, [version]);

    useEffect(() => {
        let cancelled = false;
        const applyVersion = (next) => {
            const value = String(next || '');
            if (!value) return;
            setLiveVersion((current) => (current === value ? current : value));
            const meta = document.querySelector('meta[name="sts-spritesheet-version"]');
            if (meta) meta.setAttribute('content', value);
        };
        const check = async () => {
            const live = await fetchLiveSpritesheetVersion();
            if (!cancelled && live) applyVersion(live);
        };
        const onVersionEvent = (event) => applyVersion(event?.detail);
        window.addEventListener('sts-spritesheet-version-change', onVersionEvent);
        window.addEventListener('focus', check);
        const onVisibility = () => {
            if (!document.hidden) check();
        };
        document.addEventListener('visibilitychange', onVisibility);
        const interval = setInterval(check, 5000);
        return () => {
            cancelled = true;
            clearInterval(interval);
            window.removeEventListener('sts-spritesheet-version-change', onVersionEvent);
            window.removeEventListener('focus', check);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, []);

    if (!usesSpriteStyles(pathname)) return null;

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
