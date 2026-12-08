'use client';

// The pumpkin cat that peeks out from behind the footer's left side. It is
// rendered from the per-browser spooky preference (not the site-wide switch)
// so visitors who enable the decorations themselves get the same footer piece
// as when the global theme is on.
import SpookyArt from './spookyArt';
import { useSpookyTheme } from './spookyThemeContext';

export default function SpookyFooterArt() {
    const enabled = useSpookyTheme();
    if (!enabled) return null;
    return (
        <div className="spooky-footer-art" aria-hidden="true">
            <SpookyArt name="spooky_assets_0001" width={128} />
        </div>
    );
}
