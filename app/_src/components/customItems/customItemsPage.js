'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import Select from 'react-select';
import { Button, ErrorText, Input, LoginPrompt, Muted, Page, Title } from '../ui';
import styles from '../../styles/CustomItems.module.css';
import dbStyles from '../../styles/Database.module.css';
import itemsStyles from '../../styles/Items.module.css';
import sf from '../../styles/SearchForm.module.css';
import FloatingLabel from '../items/floatingLabel';
import { FilterRow, selectTheme, selectStyles } from '../builds/filterRow';
import CustomItemsSkeleton, { CustomItemCardSkeleton } from './customItemsSkeleton';
import CustomItemCard from './customItemCard';
import CustomItemHeart from './customItemHeart';
import SpookyArt from '../spookyArt';
import { getStsBase } from '../../utils/base';
import { useSessionState } from '../header';
import { MyPagesTabs } from '../databaseTabs';
import { isCustomItemsCacheEnabled } from '../../utils/cachePrefs';
import { useTranslation } from '../useTranslation';
import { readCustomItemsCache, writeCustomItemsCache } from './customItemsUtils';
import { ITEM_FILTER_OPTIONS, ITEM_TYPE_TOKEN_GROUPS } from '../../utils/customItemTypes';

const chipTooltipStyle = { display: 'inline-flex', alignItems: 'center', gap: 5 };

// Same pencil as the builder header's build-name edit button.
function EditIcon() {
    return (
        <svg
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
        </svg>
    );
}

export default function CustomItemsPage() {
    const t = useTranslation();
    const router = useRouter();
    const session = useSessionState();
    const user = session.user;
    const authChecked = session.checked;
    const base = getStsBase();

    const [items, setItems] = React.useState(null);
    const [rows, setRows] = React.useState([{ key: 0, category: null, value: null }]);
    const [searchName, setSearchName] = React.useState('');
    const [sort, setSort] = React.useState('top');
    const [error, setError] = React.useState(null);
    const [copiedId, setCopiedId] = React.useState(null);
    const [confirmDeleteId, setConfirmDeleteId] = React.useState(null); // item id awaiting 2nd click
    const [publicBusyId, setPublicBusyId] = React.useState(null); // item id whose visibility is saving

    React.useEffect(() => {
        if (!authChecked || !user) return undefined;
        let active = true;
        const userId = user.id;
        // Cache-first: show the stored list immediately (when the "Cache
        // custom items" setting is on), then refresh from the server.
        if (isCustomItemsCacheEnabled()) {
            const cached = readCustomItemsCache(userId);
            if (cached && active) setItems(cached);
        }
        fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                if (!active) return;
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                writeCustomItemsCache(userId, list);
            })
            .catch(() => {
                if (active) {
                    // Only surface an error when there was no cached list to
                    // fall back on.
                    if (!readCustomItemsCache(userId)) {
                        setItems([]);
                        setError('load');
                    }
                }
            });
        return () => {
            active = false;
        };
    }, [authChecked, user, base]);

    function refreshItems() {
        const userId = user ? user.id : null;
        return fetch(`${base}/api/v2/custom-items`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                const list = Array.isArray(data.items) ? data.items : [];
                setItems(list);
                // Mutations refresh through here, so the cache always tracks
                // saves/edits/deletes.
                if (userId) writeCustomItemsCache(userId, list);
            });
    }

    // The management buttons live inside the card, which is a link - stop the
    // click from navigating (same pattern as the builds page's card actions).
    const stop = (fn) => (event) => {
        event.preventDefault();
        event.stopPropagation();
        fn();
    };

    function openEdit(item) {
        router.push(`${base}/custom-items/${encodeURIComponent(item.id)}/edit`);
    }

    function deleteItem(id) {
        fetch(`${base}/api/v2/custom-items/${id}`, { method: 'DELETE' })
            .then((response) => (response.ok ? refreshItems() : Promise.reject(new Error('HTTP ' + response.status))))
            .catch(() => setError('delete'));
    }

    function requestDeleteItem(item) {
        if (confirmDeleteId === item.id) {
            setConfirmDeleteId(null);
            deleteItem(item.id);
            return;
        }
        setConfirmDeleteId(item.id);
        setTimeout(() => setConfirmDeleteId((cur) => (cur === item.id ? null : cur)), 2500);
    }

    // Public/private switch: public items appear in the custom items database
    // and their share link works for everyone; private items are only visible
    // to their owner.
    function togglePublic(item) {
        if (publicBusyId) return;
        setPublicBusyId(item.id);
        setError(null);
        fetch(`${base}/api/v2/custom-items/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isPublic: !item.isPublic }),
        })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('HTTP ' + response.status))))
            .then((data) => {
                const updated = data && data.item ? data.item : { ...item, isPublic: !item.isPublic };
                // Update the list in place (and the cache) so the card's
                // badge/button flip without refetching the whole list.
                setItems((prev) => {
                    if (!prev) return prev;
                    const list = prev.map((cur) => (cur.id === item.id ? { ...cur, ...updated } : cur));
                    if (user) writeCustomItemsCache(user.id, list);
                    return list;
                });
            })
            .catch(() => setError('visibility'))
            .finally(() => setPublicBusyId(null));
    }

    function copyShareLink(item) {
        const url = `${window.location.origin}${base}/custom-items/${item.id}`;
        navigator.clipboard
            .writeText(url)
            .then(() => {
                setCopiedId(item.id);
                setTimeout(() => setCopiedId((current) => (current === item.id ? null : current)), 1500);
            })
            .catch(() => {});
    }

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

    function resetFilters() {
        setRows([{ key: Date.now(), category: null, value: null }]);
        setSearchName('');
        setSort('top');
    }

    // Search/filter/sort over the user's own items. The list is fully loaded,
    // so the controls mirror the custom items database client-side.
    const visibleItems = React.useMemo(() => {
        if (!items) return null;
        const query = searchName.trim().toLowerCase();
        let result = query ? items.filter((item) => (item.name || '').toLowerCase().includes(query)) : [...items];

        const applied = {};
        for (const r of rows) {
            if (!r.category || !r.value || r.value === 'Any' || applied[r.category]) continue;
            applied[r.category] = r.value;
        }
        if (applied.type) {
            const allowed = ITEM_TYPE_TOKEN_GROUPS[applied.type] || [applied.type];
            const allowedLower = new Set(allowed.map((value) => value.toLowerCase()));
            result = result.filter((item) => allowedLower.has(String(item.type || '').toLowerCase()));
        }
        if (applied.author) {
            const author = applied.author.toLowerCase();
            result = result.filter((item) => ((item.authorName || '') + ' ').toLowerCase().includes(author));
        }

        const decorated = result.map((item) => ({
            item,
            time: Date.parse(item.createdAt || 0) || 0,
        }));
        decorated.sort((a, b) => {
            if (sort === 'new') return b.time - a.time;
            const favDiff = (b.item.favouriteCount || 0) - (a.item.favouriteCount || 0);
            return favDiff !== 0 ? favDiff : b.time - a.time;
        });
        return decorated.map((entry) => entry.item);
    }, [items, searchName, rows, sort]);

    if (!authChecked) {
        return <CustomItemsSkeleton />;
    }

    if (!user) {
        return (
            <Page>
                <Title>{t('customItems.title')}</Title>
                <MyPagesTabs active="custom-items" />
                <LoginPrompt href="/api/auth/discord/login?next=/custom-items" action={t('auth.loginWithDiscord')}>
                    {t('customItems.loginRequired')}
                </LoginPrompt>
            </Page>
        );
    }

    return (
        <Page>
            <Title>{t('customItems.title')}</Title>
            <MyPagesTabs active="custom-items" />
            <div className={styles.main}>

                {error === 'load' && <ErrorText>{t('customItems.loadError')}</ErrorText>}
                {error === 'delete' && <ErrorText>{t('customItems.deleteError')}</ErrorText>}
                {error === 'visibility' && <ErrorText>{t('customItems.visibilityError')}</ErrorText>}

                {items === null ? (
                    <div className={styles.itemGrid}>
                        {Array.from({ length: 6 }).map((_, i) => (
                            <CustomItemCardSkeleton key={i} />
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <Muted>
                        <SpookyArt
                            name="spooky_assets_0006"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        {t('customItems.myItems.empty')}
                    </Muted>
                ) : (
                    <>
                        <div className={dbStyles.sortControl}>
                            <FloatingLabel label={t('database.filters.sort')}>
                                <Select
                                    classNamePrefix="sts-select"
                                    instanceId="my-items-sort"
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
                                onClick={() => {}}
                            />
                            <input
                                type="button"
                                className={sf.warningButton}
                                value={t('common.reset')}
                                onClick={resetFilters}
                                aria-label={t('customItems.database.resetAria')}
                            />
                        </div>
                        <div className={styles.newItemRow}>
                            <Button as="a" className={styles.addBtn} href={`${base}/custom-items/new`}>
                                {t('customItems.form.newTitle')}
                            </Button>
                        </div>
                        {visibleItems.length === 0 ? (
                            <Muted>
                                <SpookyArt
                                    name="spooky_assets_0011"
                                    width={128}
                                    style={{ display: 'block', margin: '0 auto 10px' }}
                                />
                                {t('customItems.myItems.noResults')}
                            </Muted>
                        ) : (
                            <div className={`${styles.itemGrid} ${styles.searchResults}`}>
                                {visibleItems.map((item) => (
                                    <CustomItemCard
                                        key={item.id}
                                        item={item}
                                        href={`${base}/custom-items/${item.id}/edit`}
                                        heart={
                                            <CustomItemHeart
                                                itemId={item.id}
                                                favourite={item.myFavourite}
                                                count={item.favouriteCount}
                                                user={user}
                                            />
                                        }
                                        topRight={
                                            <>
                                                <button
                                                    type="button"
                                                    className={`${dbStyles.copyLinkBtn} ${styles.cardActionBtn}${
                                                        copiedId === item.id
                                                            ? ` ${dbStyles.copyLinkBtnDone}`
                                                            : ''
                                                    }`}
                                                    onClick={stop(() => copyShareLink(item))}
                                                    aria-label={t('builds.copyLink')}
                                                >
                                                    <span
                                                        className={itemsStyles.enchantTooltip}
                                                        style={chipTooltipStyle}
                                                    >
                                                        <svg
                                                            viewBox="0 0 24 24"
                                                            width="15"
                                                            height="15"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="2"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            aria-hidden="true"
                                                        >
                                                            {copiedId === item.id ? (
                                                                <path d="M4 12.5l5 5L20 6.5" />
                                                            ) : (
                                                                <>
                                                                    <rect
                                                                        x="9"
                                                                        y="9"
                                                                        width="11"
                                                                        height="11"
                                                                        rx="1.5"
                                                                    />
                                                                    <path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H16" />
                                                                </>
                                                            )}
                                                        </svg>
                                                        <span className={itemsStyles.enchantTooltipText}>
                                                            {copiedId === item.id
                                                                ? t('common.copied')
                                                                : t('builds.copyLink')}
                                                        </span>
                                                    </span>
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`${dbStyles.copyLinkBtn} ${styles.cardActionBtn}`}
                                                    onClick={stop(() => openEdit(item))}
                                                    aria-label={`${t('common.edit')} ${item.name}`}
                                                >
                                                    <span
                                                        className={itemsStyles.enchantTooltip}
                                                        style={chipTooltipStyle}
                                                    >
                                                        <EditIcon />
                                                        <span className={itemsStyles.enchantTooltipText}>
                                                            {t('common.edit')}
                                                        </span>
                                                    </span>
                                                </button>
                                            </>
                                        }
                                        actions={
                                            <div className={styles.cardActions}>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={`${styles.rowBtn}${
                                                        item.isPublic ? ` ${styles.rowBtnPublic}` : ''
                                                    }`}
                                                    onClick={stop(() => togglePublic(item))}
                                                    disabled={publicBusyId === item.id}
                                                    title={
                                                        item.isPublic
                                                            ? t('database.unpublish')
                                                            : t('database.publicise')
                                                    }
                                                >
                                                    {item.isPublic
                                                        ? t('database.publicBadge')
                                                        : t('database.publicise')}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className={`${styles.rowBtn} ${styles.rowBtnDanger}`}
                                                    onClick={stop(() => requestDeleteItem(item))}
                                                >
                                                    {confirmDeleteId === item.id
                                                        ? t('customItems.confirm')
                                                        : t('common.delete')}
                                                </Button>
                                            </div>
                                        }
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>
        </Page>
    );
}
