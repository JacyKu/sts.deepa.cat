'use client';

import React from 'react';

const STORAGE_KEY = 'hideQuestItems';

const HideQuestItemsContext = React.createContext({ hidden: false, toggle: () => {} });

export function HideQuestItemsProvider({ children }) {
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
    return <HideQuestItemsContext.Provider value={value}>{children}</HideQuestItemsContext.Provider>;
}

export function useHideQuestItems() {
    return React.useContext(HideQuestItemsContext);
}
