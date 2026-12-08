'use client';

import React from 'react';
import { useTranslation } from './useTranslation';
import {
    isSnowEnabledByUser,
    isSpookyEnabledByUser,
    setSnowEnabledByUser,
    setSpookyEnabledByUser,
    subscribeSeasonalPrefs,
} from '../utils/seasonalPrefs';

// Settings -> Seasonal effects. These toggles only hide the decorations for
// this browser; the moderation switches still decide whether they are live
// for the site at all.
function SeasonalToggle({ labelKey, hintKey, readPref, writePref, className, defaultEnabled = true } = {}) {
    const t = useTranslation();
    const [enabled, setEnabled] = React.useState(defaultEnabled);

    React.useEffect(() => {
        setEnabled(readPref());
        return subscribeSeasonalPrefs(() => setEnabled(readPref()));
    }, [readPref]);

    return (
        <label className={className || ''}>
            <input
                type="checkbox"
                checked={enabled}
                onChange={() => {
                    const next = !enabled;
                    setEnabled(next);
                    writePref(next);
                }}
                aria-label={t(labelKey)}
                title={t(hintKey)}
            />
            {t(labelKey)}
        </label>
    );
}

export function SpookyDecorationsToggle({ className } = {}) {
    return (
        <SeasonalToggle
            className={className}
            labelKey="settings.halloween"
            hintKey="settings.halloweenHint"
            readPref={isSpookyEnabledByUser}
            writePref={setSpookyEnabledByUser}
            defaultEnabled={false}
        />
    );
}

export function SnowEffectsToggle({ className } = {}) {
    return (
        <SeasonalToggle
            className={className}
            labelKey="settings.snow"
            hintKey="settings.snowHint"
            readPref={isSnowEnabledByUser}
            writePref={setSnowEnabledByUser}
        />
    );
}
