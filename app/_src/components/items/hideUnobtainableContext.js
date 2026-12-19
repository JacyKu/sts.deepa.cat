'use client';

import React from 'react';

const STORAGE_KEY = 'hideUnobtainable';

const HideUnobtainableContext = React.createContext({ hidden: false, toggle: () => {} });

export function HideUnobtainableProvider({ children }) {
    const [hidden, setHidden] = React.useState(false);
    React.useEffect(() => {
        try {
            setHidden(localStorage.getItem(STORAGE_KEY) === 'true');
        } catch (e) {}
    }, []);
    const toggle = React.useCallback(() => {
        setHidden((h) => {
            const next = !h;
            try {
                localStorage.setItem(STORAGE_KEY, String(next));
            } catch (e) {}
            return next;
        });
    }, []);
    const value = React.useMemo(() => ({ hidden, toggle }), [hidden, toggle]);
    return <HideUnobtainableContext.Provider value={value}>{children}</HideUnobtainableContext.Provider>;
}

export function useHideUnobtainable() {
    return React.useContext(HideUnobtainableContext);
}
