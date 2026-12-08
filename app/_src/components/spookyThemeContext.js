'use client';

import React from 'react';
import SpookyEnding from './spookyEnding';
import {
    isSnowEnabledByUser,
    isSpookyEnabledByUser,
    markSnowSwitch,
    markSpookySwitch,
    setSnowEnabledByUser,
    setSpookyEnabledByUser,
    subscribeSeasonalPrefs,
} from '../utils/seasonalPrefs';

// The site-wide seasonal switches (moderation -> Theme). The root layout
// reads them server-side and provides them here. Changing a switch resets
// every browser's preference, but visitors can still turn either effect on or
// off for themselves in Settings -> Seasonal effects, even while the site-wide
// switch is off.
//
// Spooky Month has an extra farewell state: switching the site-wide theme off
// starts a one-day goodbye during which the art stays up and this browser is
// asked once whether to end it (with the Deltarune explosion). That prompt
// belongs to the site-wide theme only - a visitor who turned the decorations
// off in their own settings never sees it.
const SpookyThemeContext = React.createContext(true);
const SnowThemeContext = React.createContext(false);
const SPOOKY_ENDED_KEY = 'sts.spookyEndedAt';

// How often an open page asks whether the themes changed. Every page already
// keeps a notifications SSE connection open, so this stays on the gentle side;
// it only runs while a decoration is on or the farewell prompt is still
// waiting.
const POLL_MS = 60 * 1000;

export function SpookyThemeProvider({ enabled, ending = false, endedAt = null, snow = false, children }) {
    // Server props on first render, then kept live by the poll below.
    const [live, setLive] = React.useState({
        active: enabled !== false,
        ending: Boolean(ending),
        endedAt: endedAt ? String(endedAt) : null,
        snow: Boolean(snow),
    });
    // This browser already confirmed the current farewell event.
    const [ended, setEnded] = React.useState(false);
    // The stored flag is only known after hydration; hold the prompt back
    // until then so an already-exploded browser never flashes the modal.
    const [ready, setReady] = React.useState(!ending);
    // This browser's own preferences (Settings -> Seasonal effects).
    // Halloween starts off (the boot script hides the art until it is
    // enabled); snow follows the site-wide switch until changed.
    const [prefs, setPrefs] = React.useState({ spooky: false, snow: Boolean(snow) });

    React.useEffect(() => {
        setLive({
            active: enabled !== false,
            ending: Boolean(ending),
            endedAt: endedAt ? String(endedAt) : null,
            snow: Boolean(snow),
        });
    }, [enabled, ending, endedAt, snow]);

    // Read the per-browser toggles after hydration and follow changes made in
    // Settings (same tab) or another tab. The boot script mirrors the Spooky
    // preference onto <html> so the art is hidden before the first paint.
    React.useEffect(() => {
        const read = () => {
            const next = { spooky: isSpookyEnabledByUser(), snow: isSnowEnabledByUser() };
            setPrefs(next);
            if (next.spooky) document.documentElement.removeAttribute('data-spooky-hidden');
            else document.documentElement.setAttribute('data-spooky-hidden', '1');
        };
        read();
        return subscribeSeasonalPrefs(read);
    }, []);

    // The site-wide snow switch resets this browser's choice when a moderator
    // flips it: turning it off turns snow off for everyone, turning it on
    // turns it on. Visitors can still toggle it back in Settings afterwards,
    // which is why the decoration follows their preference below instead of
    // the switch directly.
    const snowSwitch = React.useRef(Boolean(snow));
    React.useEffect(() => {
        if (snowSwitch.current === Boolean(live.snow)) return;
        snowSwitch.current = Boolean(live.snow);
        setSnowEnabledByUser(Boolean(live.snow));
        markSnowSwitch(Boolean(live.snow));
    }, [live.snow]);

    // The site-wide Halloween switch works the same way: when the theme turns
    // on (or the farewell expires and the art finally goes away) every browser
    // follows it. In between, the decoration follows the visitor's preference,
    // so they can turn it on even while the site-wide theme is off.
    const spookySwitch = React.useRef(enabled !== false);
    React.useEffect(() => {
        if (spookySwitch.current === Boolean(live.active)) return;
        spookySwitch.current = Boolean(live.active);
        setSpookyEnabledByUser(Boolean(live.active));
        markSpookySwitch(Boolean(live.active));
    }, [live.active]);

    // One explosion per farewell event: the confirmed event id is remembered
    // in this browser (and mirrored on <html> so the boot script can hide the
    // art before the first paint).
    React.useEffect(() => {
        if (!live.ending || !live.endedAt) {
            setEnded(false);
            setReady(true);
            document.documentElement.removeAttribute('data-spooky-ended');
            return;
        }
        let done = false;
        try {
            done = window.localStorage.getItem(SPOOKY_ENDED_KEY) === live.endedAt;
        } catch (e) {
            done = false;
        }
        setEnded(done);
        setReady(true);
        if (done) document.documentElement.setAttribute('data-spooky-ended', '1');
        else document.documentElement.removeAttribute('data-spooky-ended');
    }, [live.ending, live.endedAt]);

    // Notice the switches (and the end of the farewell day) without a reload.
    // Runs while either decoration is up (or the prompt is waiting), so a tab
    // that confirmed still notices a theme being turned back on. Each effect
    // keeps polling while this browser enabled it, even if the site-wide
    // switch is off, so a later toggle is noticed too.
    React.useEffect(() => {
        if (!live.active && !live.ending && !live.snow && !prefs.snow && !prefs.spooky) return undefined;
        let cancelled = false;
        const timer = setInterval(async () => {
            if (document.visibilityState === 'hidden') return;
            try {
                const response = await fetch('/api/v2/spooky', { cache: 'no-store' });
                if (!response.ok) return;
                const data = await response.json();
                if (cancelled) return;
                setLive({
                    active: Boolean(data.active),
                    ending: Boolean(data.ending),
                    endedAt: data.endedAt ? String(data.endedAt) : null,
                    snow: Boolean(data.snow),
                });
            } catch (e) {
                // transient failure; the next tick retries
            }
        }, POLL_MS);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [live.active, live.ending, live.snow, prefs.snow, prefs.spooky]);

    function confirmEnd() {
        try {
            window.localStorage.setItem(SPOOKY_ENDED_KEY, live.endedAt || '');
        } catch (e) {
            // storage unavailable; the explosion still plays once per page view
        }
        document.documentElement.setAttribute('data-spooky-ended', '1');
        setEnded(true);
    }

    const show = prefs.spooky && !ended;
    const prompt = live.ending && ready && prefs.spooky;
    const showSnow = prefs.snow;

    return (
        <SpookyThemeContext.Provider value={show}>
            <SnowThemeContext.Provider value={showSnow}>
                {children}
                {prompt && <SpookyEnding ended={ended} onConfirm={confirmEnd} />}
            </SnowThemeContext.Provider>
        </SpookyThemeContext.Provider>
    );
}

export function useSpookyTheme() {
    return React.useContext(SpookyThemeContext);
}

export function useSnowTheme() {
    return React.useContext(SnowThemeContext);
}

export default SpookyThemeProvider;
