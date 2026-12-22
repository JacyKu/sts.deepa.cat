'use client';

import React from 'react';
import styles from '../styles/Account.module.css';
import { useTranslation } from './useTranslation';
import { getStsBase } from '../utils/base';
import { Button, Card, ErrorText, Input, Muted, SuccessText, Tabs } from './ui';

const MAX_NAME = 24;

function emptyDraft() {
    return {
        name: '',
        isPublic: true,
        showLeaderboards: true,
        showFavouriteBuilds: true,
        showPublicBuilds: true,
        showDecks: true,
        showCustomItems: true,
        showMinecraft: true,
        displayName: '',
        showDisplayNameOnCards: false,
        nicknames: [],
        featuredBuilds: [],
    };
}

function draftFromProfile(profile) {
    if (!profile) return emptyDraft();
    return {
        name: profile.name || '',
        isPublic: profile.isPublic !== false,
        showLeaderboards: profile.showLeaderboards !== false,
        showFavouriteBuilds: profile.showFavouriteBuilds !== false,
        showPublicBuilds: profile.showPublicBuilds !== false,
        showDecks: profile.showDecks !== false,
        showCustomItems: profile.showCustomItems !== false,
        showMinecraft: profile.showMinecraft !== false,
        displayName: profile.displayName || profile.name || '',
        showDisplayNameOnCards: Boolean(profile.showDisplayNameOnCards),
        nicknames: Array.isArray(profile.nicknames) ? profile.nicknames : [],
        featuredBuilds: Array.isArray(profile.featuredBuilds) ? profile.featuredBuilds : [],
    };
}

function collectDraftNames(draft) {
    const names = [];
    const seen = new Set();
    for (const raw of [draft.name, ...(draft.nicknames || [])]) {
        const name = String(raw || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        names.push(name);
    }
    return names;
}

async function apiRequest(url, options) {
    const response = await fetch(url, options);
    let body = null;
    try {
        body = await response.json();
    } catch {
        body = null;
    }
    if (!response.ok) {
        const error = new Error((body && body.error) || 'HTTP ' + response.status);
        error.code = body && body.error;
        throw error;
    }
    return body || {};
}

export default function AccountProfileSection() {
    const t = useTranslation();
    const base = getStsBase();
    const [data, setData] = React.useState(null);
    const [draft, setDraft] = React.useState(emptyDraft);
    const [loading, setLoading] = React.useState(true);
    const [loadError, setLoadError] = React.useState(false);
    const [actionError, setActionError] = React.useState(null);
    const [notice, setNotice] = React.useState(null);
    const [busy, setBusy] = React.useState(null);
    const [copied, setCopied] = React.useState(false);
    const [featuredSource, setFeaturedSource] = React.useState('own');
    const [featuredSearch, setFeaturedSearch] = React.useState('');
    const activeRef = React.useRef(true);

    function storeData(next) {
        setData(next);
        setDraft(draftFromProfile(next && next.profile));
    }

    function load() {
        setLoading(true);
        setLoadError(false);
        apiRequest('/api/v2/account/profile')
            .then((next) => {
                if (!activeRef.current) return;
                storeData(next);
            })
            .catch(() => {
                if (activeRef.current) setLoadError(true);
            })
            .finally(() => {
                if (activeRef.current) setLoading(false);
            });
    }

    React.useEffect(() => {
        activeRef.current = true;
        load();
        return () => {
            activeRef.current = false;
        };
    }, []);

    const minName = (data && data.nameMinLength) || 3;
    const maxName = (data && data.nameMaxLength) || MAX_NAME;
    const namePlaceholder = t('profile.account.namePlaceholder').replace('{min}', String(minName));
    const nameInvalid = t('profile.account.nameInvalid').replace('{min}', String(minName));

    function errorMessage(code, fallback) {
        if (code === 'invalid_name') return nameInvalid;
        if (code === 'invalid_nickname') return t('profile.account.nicknameInvalid');
        if (code === 'invalid_display_name') return t('profile.account.displayNameInvalid');
        if (code === 'name_taken') return t('profile.account.nameTaken');
        if (code === 'already_exists') return t('profile.account.alreadyExists');
        if (code === 'invalid_featured_build') return t('profile.account.featuredInvalid');
        return fallback;
    }

    function runAction(kind, request, fallbackError, successMessage) {
        setBusy(kind);
        setActionError(null);
        setNotice(null);
        return request
            .then((next) => {
                if (!activeRef.current) return;
                if (next && (next.profile !== undefined || next.deleted !== undefined || next.profile === null)) {
                    storeData(next);
                } else {
                    load();
                }
                if (successMessage) setNotice(successMessage);
            })
            .catch((error) => {
                if (activeRef.current) setActionError(errorMessage(error && error.code, fallbackError));
            })
            .finally(() => {
                if (activeRef.current) setBusy(null);
            });
    }

    function createProfile() {
        runAction(
            'create',
            apiRequest('/api/v2/account/profile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: draft.name }),
            }),
            t('profile.account.createError'),
            t('profile.account.created')
        );
    }

    function saveProfile() {
        const names = collectDraftNames(draft);
        const requestedDisplay = String(draft.displayName || '')
            .trim()
            .toLowerCase();
        const displayName = names.find((name) => name.toLowerCase() === requestedDisplay) || names[0] || '';
        runAction(
            'save',
            apiRequest('/api/v2/account/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: draft.name,
                    isPublic: draft.isPublic,
                    showLeaderboards: draft.showLeaderboards,
                    showFavouriteBuilds: draft.showFavouriteBuilds,
                    showPublicBuilds: draft.showPublicBuilds,
                    showDecks: draft.showDecks,
                    showCustomItems: draft.showCustomItems,
                    showMinecraft: draft.showMinecraft,
                    displayName,
                    showDisplayNameOnCards: draft.showDisplayNameOnCards,
                    nicknames: draft.nicknames.map((value) => value.trim()).filter(Boolean),
                    featuredBuilds: draft.featuredBuilds,
                }),
            }),
            t('profile.account.saveError'),
            t('profile.account.saved')
        );
    }

    function restoreProfile() {
        runAction(
            'restore',
            apiRequest('/api/v2/account/profile/restore', { method: 'POST' }),
            t('profile.account.restoreError'),
            t('profile.account.restored')
        );
    }

    function copyLink() {
        if (!data || !data.profile) return;
        const url = `${window.location.origin}${base}/u/${encodeURIComponent(data.profile.name)}`;
        navigator.clipboard
            ?.writeText(url)
            .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => {});
    }

    function setFlag(key, value) {
        setDraft((current) => ({ ...current, [key]: value }));
    }

    function updateNickname(index, value) {
        setDraft((current) => {
            const nicknames = [...current.nicknames];
            nicknames[index] = value;
            return { ...current, nicknames };
        });
    }

    function addNickname() {
        setDraft((current) => {
            const limit = (data && data.nicknameLimit) || 2;
            if (current.nicknames.length >= limit) return current;
            return { ...current, nicknames: [...current.nicknames, ''] };
        });
    }

    function removeNickname(index) {
        setDraft((current) => ({
            ...current,
            nicknames: current.nicknames.filter((_, i) => i !== index),
        }));
    }

    function toggleFeatured(buildId) {
        setDraft((current) => {
            const selected = current.featuredBuilds.includes(buildId);
            if (selected) {
                return { ...current, featuredBuilds: current.featuredBuilds.filter((id) => id !== buildId) };
            }
            const limit = (data && data.featuredLimit) || 3;
            if (current.featuredBuilds.length >= limit) return current;
            return { ...current, featuredBuilds: [...current.featuredBuilds, buildId] };
        });
    }

    if (loading && !data) {
        return (
            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.title')}</h2>
                <Muted>{t('profile.account.loading')}</Muted>
            </Card>
        );
    }

    if (loadError && !data) {
        return (
            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.title')}</h2>
                <ErrorText>{t('profile.account.loadError')}</ErrorText>
                <div className={styles.profileActions}>
                    <Button size="sm" onClick={load}>
                        {t('profile.account.retry')}
                    </Button>
                </div>
            </Card>
        );
    }

    const profile = data && data.profile;
    const deleted = data && data.deleted;
    const ownBuilds = (data && data.ownBuilds) || [];
    const favouriteBuilds = (data && data.favouriteBuilds) || [];
    const featuredLimit = (data && data.featuredLimit) || 3;
    const nicknameLimit = (data && data.nicknameLimit) || 2;
    const currentNames = collectDraftNames(draft);
    const selectedDisplayName =
        currentNames.find(
            (name) =>
                name.toLowerCase() ===
                String(draft.displayName || '')
                    .trim()
                    .toLowerCase()
        ) ||
        currentNames[0] ||
        '';
    const buildChoiceById = new Map();
    for (const build of [...ownBuilds, ...favouriteBuilds]) {
        if (!buildChoiceById.has(build.id)) buildChoiceById.set(build.id, build);
    }
    const featuredSourceBuilds = featuredSource === 'own' ? ownBuilds : favouriteBuilds;
    const featuredQuery = featuredSearch.trim().toLowerCase();
    const filteredFeaturedChoices = featuredQuery
        ? featuredSourceBuilds.filter((build) =>
              [build.name, build.class, build.spec, build.region]
                  .filter(Boolean)
                  .some((value) => String(value).toLowerCase().includes(featuredQuery))
          )
        : featuredSourceBuilds;
    const sectionFlags = [
        ['showLeaderboards', 'profile.account.showLeaderboards'],
        ['showFavouriteBuilds', 'profile.account.showFavouriteBuilds'],
        ['showPublicBuilds', 'profile.account.showPublicBuilds'],
        ['showDecks', 'profile.account.showDecks'],
        ['showCustomItems', 'profile.account.showCustomItems'],
        ['showMinecraft', 'profile.account.showMinecraft'],
    ];

    return (
        <Card as="section" className={styles.settingsCard}>
            <h2 className={styles.cardTitle}>{t('profile.title')}</h2>
            {notice && <SuccessText>{notice}</SuccessText>}
            {actionError && <ErrorText>{actionError}</ErrorText>}

            {deleted && (
                <div className={styles.profileDeleted}>
                    <p className={styles.profileDeletedTitle}>
                        {t('profile.account.deletedTitle').replace('{name}', deleted.name)}
                    </p>
                    <Muted>{t('profile.account.deletedHint').replace('{days}', String(data.restoreDays || 30))}</Muted>
                    {deleted.restoreUntil && (
                        <Muted>
                            {t('profile.account.restoreUntil').replace(
                                '{date}',
                                String(deleted.restoreUntil).slice(0, 10)
                            )}
                        </Muted>
                    )}
                    <div className={styles.profileActions}>
                        <Button onClick={restoreProfile} disabled={busy === 'restore'}>
                            {busy === 'restore' ? t('profile.account.restoring') : t('profile.account.restore')}
                        </Button>
                    </div>
                </div>
            )}

            {!profile ? (
                <>
                    <Muted>{t('profile.account.createDescription')}</Muted>
                    {deleted && <Muted>{t('profile.account.createNewHint')}</Muted>}
                    <label className={styles.profileField}>
                        <span>{t('profile.account.nameLabel')}</span>
                        <Input
                            value={draft.name}
                            maxLength={maxName}
                            onChange={(event) => setFlag('name', event.target.value)}
                            placeholder={namePlaceholder}
                            aria-label={t('profile.account.nameLabel')}
                        />
                    </label>
                    <div className={styles.profileActions}>
                        <Button
                            variant="primary"
                            onClick={createProfile}
                            disabled={busy === 'create' || !draft.name.trim()}
                        >
                            {busy === 'create' ? t('profile.account.creating') : t('profile.account.create')}
                        </Button>
                    </div>
                </>
            ) : (
                <>
                    <div className={styles.profileActions}>
                        <Button as="a" href={`${base}/u/${encodeURIComponent(profile.name)}`} size="sm">
                            {t('profile.account.openProfile')}
                        </Button>
                        <Button size="sm" onClick={copyLink}>
                            {copied ? t('profile.account.copied') : t('profile.account.copyLink')}
                        </Button>
                    </div>
                    <label className={styles.profileField}>
                        <span>{t('profile.account.nameLabel')}</span>
                        <Input
                            value={draft.name}
                            maxLength={maxName}
                            onChange={(event) => setFlag('name', event.target.value)}
                            placeholder={namePlaceholder}
                            aria-label={t('profile.account.nameLabel')}
                        />
                    </label>
                    <div className={styles.profileNicknames}>
                        <p className={styles.profileSubTitle}>{t('profile.account.nicknamesLabel')}</p>
                        <Muted>
                            {t('profile.account.nicknamesHint').replace('{count}', String(nicknameLimit + 1))}
                        </Muted>
                        {draft.nicknames.length > 0 && (
                            <div className={styles.nicknameList}>
                                {draft.nicknames.map((nickname, index) => (
                                    <div key={index} className={styles.nicknameRow}>
                                        <Input
                                            value={nickname}
                                            maxLength={maxName}
                                            onChange={(event) => updateNickname(index, event.target.value)}
                                            placeholder={t('profile.account.nicknamePlaceholder')}
                                            aria-label={t('profile.account.nicknamePlaceholder')}
                                            className={styles.nicknameInput}
                                        />
                                        <Button size="sm" variant="ghost" onClick={() => removeNickname(index)}>
                                            {t('profile.account.nicknameRemove')}
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className={styles.profileActions}>
                            <Button size="sm" onClick={addNickname} disabled={draft.nicknames.length >= nicknameLimit}>
                                {t('profile.account.nicknameAdd')}
                            </Button>
                        </div>
                    </div>

                    <div className={styles.profileDisplayName}>
                        <p className={styles.profileSubTitle}>{t('profile.account.displayNameLabel')}</p>
                        <Muted>{t('profile.account.displayNameHint')}</Muted>
                        {currentNames.length > 0 ? (
                            currentNames.map((name) => (
                                <label key={name.toLowerCase()} className={styles.themeToggleRow}>
                                    <input
                                        type="radio"
                                        name="profile-display-name"
                                        checked={name === selectedDisplayName}
                                        onChange={() => setFlag('displayName', name)}
                                    />
                                    <span>{name}</span>
                                </label>
                            ))
                        ) : (
                            <Muted>{t('profile.account.displayNameEmpty')}</Muted>
                        )}
                        <label className={styles.themeToggleRow}>
                            <input
                                type="checkbox"
                                checked={draft.showDisplayNameOnCards}
                                onChange={(event) => setFlag('showDisplayNameOnCards', event.target.checked)}
                            />
                            <span>{t('profile.account.showDisplayNameOnCards')}</span>
                        </label>
                        <Muted>{t('profile.account.showDisplayNameOnCardsHint')}</Muted>
                    </div>

                    <label className={styles.themeToggleRow}>
                        <input
                            type="checkbox"
                            checked={draft.isPublic}
                            onChange={(event) => setFlag('isPublic', event.target.checked)}
                        />
                        <span>{t('profile.account.public')}</span>
                    </label>
                    <Muted>{t('profile.account.publicHint')}</Muted>

                    <div className={styles.profileSectionToggles}>
                        <p className={styles.profileSubTitle}>{t('profile.account.sectionsLabel')}</p>
                        {sectionFlags.map(([key, labelKey]) => (
                            <label key={key} className={styles.themeToggleRow}>
                                <input
                                    type="checkbox"
                                    checked={draft[key]}
                                    onChange={(event) => setFlag(key, event.target.checked)}
                                />
                                <span>{t(labelKey)}</span>
                            </label>
                        ))}
                    </div>

                    <div className={styles.profileFeatured}>
                        <p className={styles.profileSubTitle}>{t('profile.account.featuredLabel')}</p>
                        <Muted>{t('profile.account.featuredHint').replace('{count}', String(featuredLimit))}</Muted>

                        <div className={styles.featuredSelected}>
                            <Muted>
                                {t('profile.account.featuredSelected')
                                    .replace('{count}', String(draft.featuredBuilds.length))
                                    .replace('{max}', String(featuredLimit))}
                            </Muted>
                            {draft.featuredBuilds.length > 0 ? (
                                draft.featuredBuilds.map((buildId) => {
                                    const build = buildChoiceById.get(buildId);
                                    const label = build
                                        ? `${build.name || t('profile.account.unnamedBuild')}${
                                              build.class ? ` · ${build.class}` : ''
                                          }${build.spec ? ` · ${build.spec}` : ''}${
                                              build.region ? ` · ${build.region}` : ''
                                          }`
                                        : t('profile.account.unnamedBuild');
                                    return (
                                        <div key={buildId} className={styles.featuredSelectedRow}>
                                            <span className={styles.featuredSelectedName}>{label}</span>
                                            <Button size="sm" variant="ghost" onClick={() => toggleFeatured(buildId)}>
                                                {t('profile.account.featuredRemove')}
                                            </Button>
                                        </div>
                                    );
                                })
                            ) : (
                                <Muted>{t('profile.account.featuredEmpty')}</Muted>
                            )}
                        </div>

                        <Tabs
                            align="start"
                            compact
                            active={featuredSource}
                            label={t('profile.account.featuredSourcesLabel')}
                            tabs={[
                                {
                                    key: 'own',
                                    label: t('profile.account.featuredOwn'),
                                    onClick: () => setFeaturedSource('own'),
                                },
                                {
                                    key: 'favourite',
                                    label: t('profile.account.featuredFavourites'),
                                    onClick: () => setFeaturedSource('favourite'),
                                },
                            ]}
                        />
                        <Input
                            variant="compact"
                            type="text"
                            className={styles.featuredSearch}
                            value={featuredSearch}
                            onChange={(event) => setFeaturedSearch(event.target.value)}
                            placeholder={t('profile.account.featuredSearchPlaceholder')}
                            aria-label={t('profile.account.featuredSearchPlaceholder')}
                        />
                        <div className={styles.featuredList}>
                            {featuredSourceBuilds.length === 0 ? (
                                <Muted>
                                    {featuredSource === 'own'
                                        ? t('profile.account.noOwnBuilds')
                                        : t('profile.account.noFavourites')}
                                </Muted>
                            ) : filteredFeaturedChoices.length === 0 ? (
                                <Muted>{t('profile.account.noFeaturedResults')}</Muted>
                            ) : (
                                filteredFeaturedChoices.map((build) => {
                                    const checked = draft.featuredBuilds.includes(build.id);
                                    return (
                                        <label key={build.id} className={styles.themeToggleRow}>
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                disabled={!checked && draft.featuredBuilds.length >= featuredLimit}
                                                onChange={() => toggleFeatured(build.id)}
                                            />
                                            <span>
                                                {build.name || t('profile.account.unnamedBuild')}
                                                {build.class ? ` · ${build.class}` : ''}
                                                {build.spec ? ` · ${build.spec}` : ''}
                                                {build.region ? ` · ${build.region}` : ''}
                                            </span>
                                        </label>
                                    );
                                })
                            )}
                        </div>
                    </div>

                    <div className={styles.profileActions}>
                        <Button variant="primary" onClick={saveProfile} disabled={busy === 'save'}>
                            {busy === 'save' ? t('profile.account.saving') : t('profile.account.save')}
                        </Button>
                    </div>
                </>
            )}
        </Card>
    );
}
