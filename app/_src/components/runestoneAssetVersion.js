'use client';

import React from 'react';

const RunestoneAssetVersionContext = React.createContext('');

export function RunestoneAssetVersionProvider({ value, children }) {
    return (
        <RunestoneAssetVersionContext.Provider value={value || ''}>
            {children}
        </RunestoneAssetVersionContext.Provider>
    );
}

export function useRunestoneAssetUrl() {
    const version = React.useContext(RunestoneAssetVersionContext);
    return React.useCallback(
        (url) => {
            if (!url || !version) return url;
            return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}`;
        },
        [version]
    );
}
