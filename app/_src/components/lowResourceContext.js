'use client';

import React from 'react';
import {
    LOW_RESOURCE_KEY,
    PERFORMANCE_AUTO_KEY,
    applyPerformanceState,
    monitorFramePerformance,
    readPerformancePreferences,
    resolvePerformanceState,
} from '../utils/performanceMode';

const LowResourceContext = React.createContext({
    lowRes: false,
    toggle: () => {},
    auto: true,
    setAuto: () => {},
    detectedLow: false,
    reason: 'auto',
});

export function LowResourceProvider({ children }) {
    const [state, setState] = React.useState(() => ({
        lowRes: false,
        auto: true,
        manual: null,
        detectedLow: false,
        runtimeLow: false,
        profile: null,
        reason: 'auto',
    }));
    // The pre-paint boot script already applied the right classes/attributes.
    // Wait until the client state is synced before writing them from React so
    // hydration never briefly removes low-res from a slow device.
    const [synced, setSynced] = React.useState(false);

    React.useEffect(() => {
        let cancelled = false;
        const sync = () => {
            if (cancelled) return;
            const prefs = readPerformancePreferences();
            setState(resolvePerformanceState({ manual: prefs.manual, auto: prefs.auto }));
            setSynced(true);
        };
        sync();

        const onStorage = (event) => {
            if (
                event.key === null ||
                event.key === LOW_RESOURCE_KEY ||
                event.key === PERFORMANCE_AUTO_KEY
            ) {
                sync();
            }
        };
        window.addEventListener('storage', onStorage);
        return () => {
            cancelled = true;
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    React.useEffect(() => {
        if (!synced || typeof document === 'undefined') return;
        applyPerformanceState(document.documentElement, state.lowRes, state.auto);
    }, [synced, state.lowRes, state.auto]);

    // If automatic mode is on and the hardware check looked fine, watch a short
    // sample of real frames after startup and fall back if the page struggles.
    React.useEffect(() => {
        if (!state.auto || state.lowRes || !state.profile) return undefined;
        return monitorFramePerformance(() => {
            setState((prev) => {
                if (!prev.auto || prev.lowRes) return prev;
                return resolvePerformanceState({
                    manual: prev.manual,
                    auto: prev.auto,
                    profile: prev.profile,
                    runtimeLow: true,
                });
            });
        });
    }, [state.auto, state.lowRes, state.profile]);

    const toggle = React.useCallback(() => {
        setState((prev) => {
            const next = !prev.lowRes;
            try {
                localStorage.setItem(LOW_RESOURCE_KEY, String(next));
                localStorage.setItem(PERFORMANCE_AUTO_KEY, 'false');
            } catch (e) {}
            return resolvePerformanceState({ manual: next, auto: false, profile: prev.profile });
        });
    }, []);

    const setAuto = React.useCallback((nextAuto) => {
        const value = Boolean(nextAuto);
        setState((prev) => {
            try {
                if (value) {
                    localStorage.setItem(PERFORMANCE_AUTO_KEY, 'true');
                    localStorage.removeItem(LOW_RESOURCE_KEY);
                } else {
                    localStorage.setItem(PERFORMANCE_AUTO_KEY, 'false');
                    localStorage.setItem(LOW_RESOURCE_KEY, String(prev.lowRes));
                }
            } catch (e) {}
            return resolvePerformanceState({
                manual: value ? null : prev.lowRes,
                auto: value,
                profile: prev.profile,
            });
        });
    }, []);

    const value = React.useMemo(
        () => ({
            lowRes: state.lowRes,
            toggle,
            auto: state.auto,
            setAuto,
            detectedLow: state.detectedLow,
            reason: state.reason,
        }),
        [state.lowRes, state.auto, state.detectedLow, state.reason, toggle, setAuto]
    );
    return <LowResourceContext.Provider value={value}>{children}</LowResourceContext.Provider>;
}

export function useLowResource() {
    return React.useContext(LowResourceContext);
}
