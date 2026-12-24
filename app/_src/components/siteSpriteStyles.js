'use client';

import { usePathname } from 'next/navigation';
import DeferredStylesheet from './deferredStylesheet';

// Routes that render item/charm/buff sprites. Every other page skips the
// sprite stylesheets entirely instead of downloading and parsing them.
const SPRITE_ROUTE_PREFIXES = ['/items', '/builder', '/b', '/builds', '/compare', '/custom-items', '/database', '/u'];

function usesSpriteStyles(pathname) {
    const path = String(pathname || '/').replace(/^\/sts(?=\/|$)/, '') || '/';
    return SPRITE_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
}

export default function SiteSpriteStyles() {
    const pathname = usePathname();
    if (!usesSpriteStyles(pathname)) return null;

    return (
        <>
            <link rel="stylesheet" href="/spritesheets/_minecraft.css" precedence="default" />
            <link rel="stylesheet" href="/spritesheets/_itemsheet.css" precedence="default" />
            <DeferredStylesheet href="/spritesheets/_itemsheet-anim.css" />
            <link rel="stylesheet" href="/spritesheets/_charmsheet.css" precedence="default" />
        </>
    );
}
