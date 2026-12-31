'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Account.module.css';
import { useTranslation } from './useTranslation';
import { getStsBase } from '../utils/base';
import { filterBadWords } from '../utils/badWords';
import RedXOverlay, { useRedX } from './redXOverlay';
import { Badge, Button, Card, ErrorText, Input, Muted, SuccessText, Tabs } from './ui';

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
        pronouns: '',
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
        pronouns: profile.pronouns || '',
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

function normalizePronouns(value) {
    const trimmed = String(value || '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!trimmed) return '';
    const parts = trimmed.split('/');
    const first = (parts[0] || '').trim();
    const second = (parts[1] || '').trim();
    if (!first) return '';
    return second ? `${first}/${second}` : first;
}

// Normalise the editable draft so whitespace, duplicate names and the display
// name fallback do not count as unsaved changes.
function normalizedDraft(draft) {
    const names = collectDraftNames(draft);
    const requestedDisplay = String(draft.displayName || '')
        .trim()
        .toLowerCase();
    const displayName = names.find((name) => name.toLowerCase() === requestedDisplay) || names[0] || '';
    return {
        name: String(draft.name || '').trim(),
        isPublic: Boolean(draft.isPublic),
        showLeaderboards: Boolean(draft.showLeaderboards),
        showFavouriteBuilds: Boolean(draft.showFavouriteBuilds),
        showPublicBuilds: Boolean(draft.showPublicBuilds),
        showDecks: Boolean(draft.showDecks),
        showCustomItems: Boolean(draft.showCustomItems),
        showMinecraft: Boolean(draft.showMinecraft),
        displayName,
        pronouns: normalizePronouns(draft.pronouns),
        showDisplayNameOnCards: Boolean(draft.showDisplayNameOnCards),
        nicknames: names.slice(1),
        featuredBuilds: Array.isArray(draft.featuredBuilds) ? draft.featuredBuilds : [],
    };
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
        if (body && body.limit) error.limit = body.limit;
        throw error;
    }
    return body || {};
}

export default function AccountProfileSection() {
    const t = useTranslation();
    const base = getStsBase();
    const { showRedX, triggerRedX } = useRedX();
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
    const [playerClaimName, setPlayerClaimName] = React.useState('');
    const [claimBusy, setClaimBusy] = React.useState(null);
    const [claimError, setClaimError] = React.useState(null);
    const [claimNotice, setClaimNotice] = React.useState(null);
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
    const pronounsMax = (data && data.pronounsMaxLength) || 24;

    function errorMessage(code, fallback) {
        if (code === 'invalid_name') return nameInvalid;
        if (code === 'invalid_nickname') return t('profile.account.nicknameInvalid');
        if (code === 'invalid_display_name') return t('profile.account.displayNameInvalid');
        if (code === 'invalid_pronouns') {
            return t('profile.account.pronounsInvalid').replace('{max}', String(pronounsMax));
        }
        if (code === 'name_taken') return t('profile.account.nameTaken');
        if (code === 'already_exists') return t('profile.account.alreadyExists');
        if (code === 'invalid_featured_build') return t('profile.account.featuredInvalid');
        if (code === 'profanity') return t('profile.account.profanity');
        return fallback;
    }

    function runAction(kind, request, fallbackError, successMessage) {
        setBusy(kind);
        setActionError(null);
        setNotice(null);
        return request
            .then((next) => {
                if (!activeRef.current) return false;
                if (next && (next.profile !== undefined || next.deleted !== undefined || next.profile === null)) {
                    storeData(next);
                } else {
                    load();
                }
                if (successMessage) setNotice(successMessage);
                return true;
            })
            .catch((error) => {
                if (error && error.code === 'profanity') triggerRedX();
                if (activeRef.current) setActionError(errorMessage(error && error.code, fallbackError));
                return false;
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
        return runAction(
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
                    pronouns: normalizePronouns(draft.pronouns),
                    showDisplayNameOnCards: draft.showDisplayNameOnCards,
                    nicknames: draft.nicknames.map((value) => value.trim()).filter(Boolean),
                    featuredBuilds: draft.featuredBuilds,
                }),
            }),
            t('profile.account.saveError'),
            t('profile.account.saved')
        );
    }

    function viewProfile(event) {
        if (!dirty || busy) {
            if (dirty && busy) event.preventDefault();
            return;
        }
        event.preventDefault();
        const target = `${base}/u/${encodeURIComponent(draft.name.trim() || profile.name)}`;
        saveProfile().then((saved) => {
            if (saved) window.location.href = target;
        });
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

    function clearMessages() {
        setNotice(null);
        setActionError(null);
    }

    function setFlag(key, value) {
        clearMessages();
        setDraft((current) => ({ ...current, [key]: value }));
    }

    function updateName(value) {
        const { cleaned, found } = filterBadWords(value);
        if (found) triggerRedX();
        setFlag('name', found ? cleaned : value);
    }

    function updateNickname(index, value) {
        const { cleaned, found } = filterBadWords(value);
        if (found) triggerRedX();
        clearMessages();
        setDraft((current) => {
            const nicknames = [...current.nicknames];
            nicknames[index] = found ? cleaned : value;
            return { ...current, nicknames };
        });
    }

    function addNickname() {
        clearMessages();
        setDraft((current) => {
            const limit = (data && data.nicknameLimit) || 2;
            if (current.nicknames.length >= limit) return current;
            return { ...current, nicknames: [...current.nicknames, ''] };
        });
    }

    function removeNickname(index) {
        clearMessages();
        setDraft((current) => ({
            ...current,
            nicknames: current.nicknames.filter((_, i) => i !== index),
        }));
    }

    function toggleFeatured(buildId) {
        clearMessages();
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

    function playerClaimErrorMessage(code, fallback, limit) {
        if (code === 'invalid_name') return t('profile.account.playerNameInvalid');
        if (code === 'player_claimed') return t('profile.account.playerNameTaken');
        if (code === 'claim_limit') {
            return t('profile.account.playerClaimLimit').replace('{count}', String(limit || 1));
        }
        if (code === 'profile_required') return t('leaderboards.players.profileRequired');
        return fallback;
    }

    function applyPlayerClaims(claims) {
        setData((current) => (current ? { ...current, playerClaims: Array.isArray(claims) ? claims : [] } : current));
    }

    function claimPlayer(event) {
        if (event) event.preventDefault();
        const name = playerClaimName.trim();
        if (!name || claimBusy) return;
        setClaimBusy('claim');
        setClaimError(null);
        setClaimNotice(null);
        apiRequest('/api/v2/leaderboards/player/claims', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name }),
        })
            .then((next) => {
                if (!activeRef.current) return;
                applyPlayerClaims(next.claims);
                setPlayerClaimName('');
                setClaimNotice(t('profile.account.playerClaimed'));
            })
            .catch((error) => {
                if (activeRef.current) {
                    setClaimError(
                        playerClaimErrorMessage(
                            error && error.code,
                            t('profile.account.playerClaimError'),
                            error && error.limit
                        )
                    );
                }
            })
            .finally(() => {
                if (activeRef.current) setClaimBusy(null);
            });
    }

    function unclaimPlayer(name) {
        if (!name || claimBusy) return;
        setClaimBusy(name);
        setClaimError(null);
        setClaimNotice(null);
        apiRequest(`/api/v2/leaderboards/player/claims?name=${encodeURIComponent(name)}`, { method: 'DELETE' })
            .then((next) => {
                if (!activeRef.current) return;
                applyPlayerClaims(next.claims);
                setClaimNotice(t('profile.account.playerUnclaimed'));
            })
            .catch(() => {
                if (activeRef.current) setClaimError(t('profile.account.playerUnclaimError'));
            })
            .finally(() => {
                if (activeRef.current) setClaimBusy(null);
            });
    }

    const profile = data && data.profile;
    const deleted = data && data.deleted;
    const ownBuilds = (data && data.ownBuilds) || [];
    const favouriteBuilds = (data && data.favouriteBuilds) || [];
    const featuredLimit = (data && data.featuredLimit) || 3;
    const nicknameLimit = (data && data.nicknameLimit) || 2;
    const playerClaims = (data && data.playerClaims) || [];
    const playerClaimLimit = (data && data.playerClaimLimit) || 1;
    const playerClaimLimitReached = playerClaims.length >= playerClaimLimit;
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
        ['showLeaderboards', 'profile.account.showLeaderboards', 'profile.account.showLeaderboardsHint'],
        ['showFavouriteBuilds', 'profile.account.showFavouriteBuilds', 'profile.account.showFavouriteBuildsHint'],
        ['showPublicBuilds', 'profile.account.showPublicBuilds', 'profile.account.showPublicBuildsHint'],
        ['showDecks', 'profile.account.showDecks', 'profile.account.showDecksHint'],
        ['showCustomItems', 'profile.account.showCustomItems', 'profile.account.showCustomItemsHint'],
        ['showMinecraft', 'profile.account.showMinecraft', 'profile.account.showMinecraftHint'],
    ];
    const dirty = Boolean(
        profile && JSON.stringify(normalizedDraft(draft)) !== JSON.stringify(normalizedDraft(draftFromProfile(profile)))
    );
    const displayNamePreview = selectedDisplayName || profile?.name || '';
    const liveProfileUrl = profile ? `${base}/u/${encodeURIComponent(profile.name)}` : '';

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

    if (!profile) {
        return (
            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.account.createTitle')}</h2>
                {notice && <SuccessText>{notice}</SuccessText>}
                {actionError && <ErrorText>{actionError}</ErrorText>}

                {deleted && (
                    <div className={styles.profileDeleted}>
                        <p className={styles.profileDeletedTitle}>
                            {t('profile.account.deletedTitle').replace('{name}', deleted.name)}
                        </p>
                        <Muted>
                            {t('profile.account.deletedHint').replace('{days}', String(data.restoreDays || 30))}
                        </Muted>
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

                <Muted>{t('profile.account.createDescription')}</Muted>
                {deleted && <Muted>{t('profile.account.createNewHint')}</Muted>}
                <label className={styles.profileField}>
                    <span>{t('profile.account.nameLabel')}</span>
                    <div className={styles.profileUrlInput}>
                        <span className={styles.profileUrlPrefix}>{base}/u/</span>
                        <Input
                            className={styles.profileNameInput}
                            value={draft.name}
                            maxLength={maxName}
                            onChange={(event) => updateName(event.target.value)}
                            placeholder={namePlaceholder}
                            aria-label={t('profile.account.nameLabel')}
                        />
                    </div>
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
                <RedXOverlay show={showRedX} />
            </Card>
        );
    }

    return (
        <>
            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.account.overviewTitle')}</h2>
                <div className={styles.profileOverview}>
                    <div className={styles.profileOverviewRow}>
                        <span className={styles.profileOverviewLabel}>{t('profile.account.profileUrlLabel')}</span>
                        <span className={`${styles.profileOverviewValue} ${styles.profileOverviewUrl}`}>
                            {liveProfileUrl}
                        </span>
                    </div>
                    <div className={styles.profileOverviewRow}>
                        <span className={styles.profileOverviewLabel}>{t('profile.account.statusLabel')}</span>
                        <Badge variant={draft.isPublic ? 'success' : 'neutral'} className={styles.profileStatusBadge}>
                            {draft.isPublic ? t('profile.account.statusPublic') : t('profile.account.statusPrivate')}
                        </Badge>
                    </div>
                    <div className={styles.profileOverviewRow}>
                        <span className={styles.profileOverviewLabel}>{t('profile.account.shownAsLabel')}</span>
                        <span className={styles.profileOverviewValue}>{displayNamePreview}</span>
                    </div>
                </div>
                <div className={styles.profileActions}>
                    <Button as="a" href={liveProfileUrl} size="sm" onClick={viewProfile}>
                        {dirty ? t('profile.account.saveAndView') : t('profile.account.openProfile')}
                    </Button>
                    <Button size="sm" onClick={copyLink}>
                        {copied ? t('profile.account.copied') : t('profile.account.copyLink')}
                    </Button>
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
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.account.namesTitle')}</h2>
                <Muted>{t('profile.account.namesHint')}</Muted>
                <label className={styles.profileField}>
                    <span>{t('profile.account.nameLabel')}</span>
                    <div className={styles.profileUrlInput}>
                        <span className={styles.profileUrlPrefix}>{base}/u/</span>
                        <Input
                            className={styles.profileNameInput}
                            value={draft.name}
                            maxLength={maxName}
                            onChange={(event) => updateName(event.target.value)}
                            placeholder={namePlaceholder}
                            aria-label={t('profile.account.nameLabel')}
                        />
                    </div>
                </label>

                <div className={`${styles.profileNicknames} ${styles.profileSubSection}`}>
                    <p className={styles.profileSubTitle}>{t('profile.account.nicknamesLabel')}</p>
                    <Muted>{t('profile.account.nicknamesHint').replace('{count}', String(nicknameLimit + 1))}</Muted>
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

                <div className={`${styles.profileDisplayName} ${styles.profileSubSection}`}>
                    <p className={styles.profileSubTitle}>{t('profile.account.pronounsLabel')}</p>
                    <Muted>{t('profile.account.pronounsHint').replace('{max}', String(pronounsMax))}</Muted>
                    <Input
                        type="text"
                        value={draft.pronouns}
                        maxLength={pronounsMax}
                        onChange={(event) => setFlag('pronouns', event.target.value)}
                        placeholder="they/them"
                        aria-label={t('profile.account.pronounsLabel')}
                        list="profile-pronoun-presets"
                        className={styles.profileNameInput}
                    />
                    <datalist id="profile-pronoun-presets">
                        <option value="he/him" />
                        <option value="she/her" />
                        <option value="they/them" />
                        <option value="he/they" />
                        <option value="she/they" />
                        <option value="any" />
                    </datalist>
                </div>

                <div className={`${styles.profileDisplayName} ${styles.profileSubSection}`}>
                    <p className={styles.profileSubTitle}>{t('profile.account.displayNameLabel')}</p>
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
                </div>

                <div className={styles.profileSubSection}>
                    <p className={styles.profileSubTitle}>{t('profile.account.cardsLabel')}</p>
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
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.account.visibilityTitle')}</h2>
                <Muted>{t('profile.account.visibilityHint')}</Muted>
                {!draft.isPublic && (
                    <div className={styles.profileNotice}>
                        <Muted>{t('profile.account.privateNotice')}</Muted>
                    </div>
                )}
                <div className={styles.profileOptionList}>
                    {sectionFlags.map(([key, labelKey, hintKey]) => (
                        <label key={key} className={styles.profileOption}>
                            <input
                                type="checkbox"
                                checked={draft[key]}
                                onChange={(event) => setFlag(key, event.target.checked)}
                            />
                            <span className={styles.profileOptionText}>
                                <span className={styles.profileOptionLabel}>{t(labelKey)}</span>
                                <span className={styles.profileOptionHint}>{t(hintKey)}</span>
                            </span>
                        </label>
                    ))}
                </div>
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.account.playersTitle')}</h2>
                <Muted>{t('profile.account.playersHint')}</Muted>
                <p className={styles.profileWarning}>{t('leaderboards.players.claimWarning')}</p>
                {claimNotice && <SuccessText>{claimNotice}</SuccessText>}
                {claimError && <ErrorText>{claimError}</ErrorText>}
                {playerClaims.length > 0 ? (
                    <div className={styles.profilePlayerList}>
                        {playerClaims.map((claim) => (
                            <div key={claim.playerName} className={styles.profilePlayerRow}>
                                <span className={styles.profilePlayerName}>{claim.playerName}</span>
                                <Button
                                    size="sm"
                                    className={styles.unlinkButton}
                                    onClick={() => unclaimPlayer(claim.playerName)}
                                    disabled={Boolean(claimBusy)}
                                >
                                    {claimBusy === claim.playerName
                                        ? t('profile.account.playerUnclaiming')
                                        : t('profile.account.playerUnclaim')}
                                </Button>
                            </div>
                        ))}
                    </div>
                ) : (
                    <Muted>{t('profile.account.playersEmpty')}</Muted>
                )}
                <form className={styles.profilePlayerForm} onSubmit={claimPlayer}>
                    <Input
                        variant="compact"
                        type="text"
                        value={playerClaimName}
                        onChange={(event) => {
                            setPlayerClaimName(event.target.value);
                            setClaimError(null);
                            setClaimNotice(null);
                        }}
                        placeholder={t('profile.account.playerNamePlaceholder')}
                        aria-label={t('profile.account.playerNameLabel')}
                        disabled={Boolean(claimBusy) || playerClaimLimitReached}
                    />
                    <Button
                        type="submit"
                        size="sm"
                        disabled={Boolean(claimBusy) || !playerClaimName.trim() || playerClaimLimitReached}
                    >
                        {claimBusy === 'claim' ? t('profile.account.playerClaiming') : t('profile.account.playerClaim')}
                    </Button>
                </form>
                <Muted className={styles.profileFieldHint}>
                    <Link href={`${base}/leaderboards/players`}>{t('profile.account.playersSearchLink')}</Link>
                </Muted>
            </Card>

            <Card as="section" className={styles.settingsCard}>
                <h2 className={styles.cardTitle}>{t('profile.account.featuredLabel')}</h2>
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
                                  }${build.spec ? ` · ${build.spec}` : ''}${build.region ? ` · ${build.region}` : ''}`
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
            </Card>

            <div className={`${styles.profileSaveBar} ${dirty ? styles.profileSaveBarDirty : ''}`}>
                <div className={styles.profileSaveStatus}>
                    {notice ? (
                        <SuccessText>{notice}</SuccessText>
                    ) : actionError ? (
                        <ErrorText>{actionError}</ErrorText>
                    ) : (
                        <Muted>{dirty ? t('profile.account.unsaved') : t('profile.account.savedState')}</Muted>
                    )}
                </div>
                <Button variant="primary" onClick={saveProfile} disabled={!dirty || busy === 'save'}>
                    {busy === 'save' ? t('profile.account.saving') : t('profile.account.save')}
                </Button>
            </div>
            <RedXOverlay show={showRedX} />
        </>
    );
}
