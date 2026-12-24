'use client';

// The signed-in user's liked custom items, with the same two switchers as the
// builds favourites page: My Builds / My Favourites / My Items, and the
// Builds / Custom items section tabs (shown to logged-in users only).
import React from 'react';
import Select from 'react-select';
import { Button, ErrorText, Input, LoginPrompt, Muted, Page, Title } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import dbStyles from '../../styles/Database.module.css';
import sf from '../../styles/SearchForm.module.css';
import InfiniteScroll from '../infiniteScroll';
import DatabaseTabs from '../databaseTabs';
import { MyPagesTabs } from '../databaseTabs';
import CustomItemCard from './customItemCard';
import CustomItemHeart from './customItemHeart';
import { CustomItemCardSkeleton } from './customItemsSkeleton';
import SpookyArt from '../spookyArt';
import FloatingLabel from '../items/floatingLabel';
import { FilterRow, selectTheme, selectStyles } from '../builds/filterRow';
import { getStsBase } from '../../utils/base';
import { useTranslation } from '../useTranslation';
import { ITEM_FILTER_OPTIONS } from '../../utils/customItemTypes';

export default function CustomItemsFavouritesPage() {
    const t = useTranslation();
    const base = getStsBase();
    const [authChecked, setAuthChecked] = React.useState(false);
    const [user, setUser] = React.useState(null);
    const [items, setItems] = React.useState([]);
    const [rows, setRows] = React.useState([{ key: 0, category: null, value: null }]);
    const [searchName, setSearchName] = React.useState('');
    const [sort, setSort] = React.useState('top');
    const [page, setPage] = React.useState(1);
    const [hasMore, setHasMore] = React.useState(true);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState(false);
    const [baseLoaded, setBaseLoaded] = React.useState(false);

    const categories = React.useMemo(
        () => [
            {
                name: 'type',
                labelKey: 'common.type',
                type: 'select',
                options: [{ value: 'Any', label: t('database.any') }, ...ITEM_FILTER_OPTIONS],
            },
            { name: 'author', labelKey: 'database.filters.author', type: 'text' },
        ],
        [t]
    );
    const sortOptions = React.useMemo(
        () => [
            { value: 'top', label: t('database.sort.top') },
            { value: 'new', label: t('database.sort.new') },
        ],
        [t]
    );

    React.useEffect(() => {
        setBaseLoaded(true);
        fetch('/api/auth/session')
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                setUser(d && d.user ? d.user : null);
                setAuthChecked(true);
            })
            .catch(() => setAuthChecked(true));
    }, []);

    const loadingRef = React.useRef(false);
    const pageRef = React.useRef(page);
    pageRef.current = page;
    const nameRef = React.useRef(searchName);
    nameRef.current = searchName;
    const rowsRef = React.useRef(rows);
    rowsRef.current = rows;
    const sortRef = React.useRef(sort);
    sortRef.current = sort;
    const loadSeq = React.useRef(0);

    function loadPage(nextPage, replace) {
        if (loadingRef.current && !replace) return;
        loadingRef.current = true;
        const seq = ++loadSeq.current;
        const params = new URLSearchParams({
            page: String(nextPage),
            limit: '24',
            sort: sortRef.current,
        });
        if (nameRef.current.trim()) params.set('q', nameRef.current.trim());
        const seen = new Set();
        for (const r of rowsRef.current) {
            if (!r.category || !r.value || r.value === 'Any' || seen.has(r.category)) continue;
            seen.add(r.category);
            params.set(r.category, r.value);
        }
        fetch(`/api/v2/custom-items/favourites?${params.toString()}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                if (seq !== loadSeq.current) return;
                setItems((prev) => (replace ? d.items : [...prev, ...d.items]));
                setHasMore(d.hasMore);
                setPage(nextPage);
                setError(false);
            })
            .catch(() => {
                if (seq === loadSeq.current) setError(true);
            })
            .finally(() => {
                if (seq === loadSeq.current) {
                    loadingRef.current = false;
                    setLoaded(true);
                }
            });
    }

    React.useEffect(() => {
        if (!authChecked || !user || !baseLoaded) return;
        setLoaded(false);
        loadPage(1, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authChecked, user, baseLoaded]);

    // Debounced refetch when filters/search/sort change (same as the public
    // database pages). The first run is skipped: the auth effect above loads.
    const filtersMounted = React.useRef(false);
    React.useEffect(() => {
        if (!filtersMounted.current) {
            filtersMounted.current = true;
            return;
        }
        if (!authChecked || !user) return;
        const timer = setTimeout(() => loadPage(1, true), 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, searchName, sort]);

    function addFilterRow() {
        setRows((prev) => [...prev, { key: Date.now(), category: null, value: null }]);
    }

    function changeCategory(key, category) {
        setRows((prev) =>
            prev.map((r) => {
                if (r.key !== key) return r;
                const cat = categories.find((c) => c.name === category);
                const first =
                    cat && cat.type === 'select'
                        ? cat.options.map((o) => (typeof o === 'string' ? o : o.value))[0]
                        : null;
                return { ...r, category, value: first };
            })
        );
    }

    function changeValue(key, value) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, value: value || null } : r)));
    }

    function deleteRow(key) {
        setRows((prev) => prev.filter((r) => r.key !== key));
    }

    function searchNow() {
        loadPage(1, true);
    }

    function resetFilters() {
        setRows([{ key: Date.now(), category: null, value: null }]);
        setSearchName('');
        setSort('top');
    }

    // Unlike from the list: the card heart updates itself; drop the card once
    // it is no longer a favourite.
    function handleToggle(itemId, state) {
        if (!state.favourite) {
            setItems((prev) => prev.filter((item) => item.id !== itemId));
        }
    }

    const hasActiveFilters = Boolean(
        searchName.trim() || rows.some((r) => r.category && r.value && r.value !== 'Any')
    );

    return (
        <Page>
            <Title>{t('database.favTitle')}</Title>
            <MyPagesTabs active="favourites" />
            {user && (
                <DatabaseTabs
                    active="custom-items"
                    tabs={[
                        { key: 'builds', label: t('database.tabs.builds'), href: `${base}/builds/favourites` },
                        {
                            key: 'custom-items',
                            label: t('database.tabs.customItems'),
                            href: `${base}/custom-items/favourites`,
                        },
                    ]}
                />
            )}

            {!authChecked || (user && !loaded) ? (
                <div className={styles.itemGrid}>
                    {Array.from({ length: 6 }).map((_, i) => (
                        <CustomItemCardSkeleton key={i} pencil={false} actions={false} />
                    ))}
                </div>
            ) : !user ? (
                <LoginPrompt
                    href={`/api/auth/discord/login?next=${encodeURIComponent('/custom-items/favourites')}`}
                    action={t('auth.loginWithDiscord')}
                >
                    {t('customItems.favourites.loginRequired')}
                </LoginPrompt>
            ) : error ? (
                <ErrorText center className={styles.favNote}>
                    {t('customItems.favourites.loadError')}
                </ErrorText>
            ) : items.length === 0 && !hasActiveFilters ? (
                <Muted center className={styles.favNote}>
                    <SpookyArt
                        name="spooky_assets_0002"
                        width={128}
                        style={{ display: 'block', margin: '0 auto 10px' }}
                    />
                    {t('customItems.favourites.empty')}
                </Muted>
            ) : (
                <>
                    <div className={dbStyles.sortControl}>
                        <FloatingLabel label={t('database.filters.sort')}>
                            <Select
                                classNamePrefix="sts-select"
                                instanceId="favourites-items-sort"
                                options={sortOptions}
                                value={sortOptions.find((o) => o.value === sort) || null}
                                onChange={(opt) => setSort(opt ? opt.value : 'top')}
                                isSearchable={false}
                                menuPosition="absolute"
                                menuPlacement="auto"
                                theme={selectTheme}
                                styles={selectStyles}
                            />
                        </FloatingLabel>
                    </div>
                    {rows.length > 0 && (
                        <div className={dbStyles.rows}>
                            {rows.map((row) => (
                                <div className={dbStyles.rowWrap} key={row.key}>
                                    <FilterRow
                                        categories={categories}
                                        row={row}
                                        onChangeCategory={changeCategory}
                                        onChangeSlot={() => {}}
                                        onChangeValue={changeValue}
                                        onDelete={deleteRow}
                                        t={t}
                                        itemGroups={{}}
                                        slotOptions={[]}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                    <div className={dbStyles.toolbar}>
                        <Button
                            className={dbStyles.addBtn}
                            aria-label={t('customItems.database.addFilter')}
                            onClick={addFilterRow}
                        >
                            {t('customItems.database.addFilter')}
                        </Button>
                    </div>
                    <Input
                        variant="search"
                        type="text"
                        className={dbStyles.searchName}
                        value={searchName}
                        onChange={(e) => setSearchName(e.target.value)}
                        placeholder={t('customItems.search.placeholder')}
                        aria-label={t('customItems.database.searchAria')}
                    />
                    <div className={sf.filterActions}>
                        <input
                            type="button"
                            className={sf.submitButton}
                            value={t('common.search')}
                            onClick={searchNow}
                        />
                        <input
                            type="button"
                            className={sf.warningButton}
                            value={t('common.reset')}
                            onClick={resetFilters}
                            aria-label={t('customItems.database.resetAria')}
                        />
                    </div>
                    {items.length === 0 ? (
                        <Muted center className={styles.favNote}>
                            {t('customItems.favourites.noResults')}
                        </Muted>
                    ) : (
                        <InfiniteScroll
                            className={`${styles.itemGrid} ${styles.searchResults}`}
                            hasMore={hasMore}
                            next={() => loadPage(pageRef.current + 1, false)}
                            loader={<Muted>{t('customItems.favourites.end')}</Muted>}
                        >
                            {items.map((item) => (
                                <CustomItemCard
                                    key={item.id}
                                    item={item}
                                    href={`${base}/custom-items/${item.id}`}
                                    authorFallback={t('customItems.card.aPlayer')}
                                    heart={
                                        <CustomItemHeart
                                            itemId={item.id}
                                            favourite={item.myFavourite}
                                            count={item.favouriteCount}
                                            user={user}
                                            onChange={(state) => handleToggle(item.id, state)}
                                        />
                                    }
                                />
                            ))}
                        </InfiniteScroll>
                    )}
                </>
            )}
        </Page>
    );
}
