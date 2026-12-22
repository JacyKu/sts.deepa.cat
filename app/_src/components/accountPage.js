'use client';

import React from 'react';
import Link from 'next/link';
import styles from '../styles/Account.module.css';
import { useSessionState } from './header';
import { useTranslation } from './useTranslation';
import { formatDateString } from '../utils/dateFormat';
import { Page, Title, Muted, ErrorText, SuccessText, Button, Card, Tabs } from './ui';

// The signed-in user's account page: Discord identity plus the Minecraft
// UUIDs linked to it. Linking itself happens in game (/sts link); this
// page is where a player disconnects a UUID so it can be linked to a
// different Discord account. Account deletion lives here too. The site
// look settings live on their own page (/settings) for everyone.
// Uploaded profile pictures: image types the browser may pick, the size cap
// (mirrors the server), and how many an account can keep.
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_UPLOADED_AVATARS = 3;

export default function AccountPage() {
    const t = useTranslation();
    const session = useSessionState();
    const avatarSource = (session.user && session.user.avatarSource) || 'discord';
    const [links, setLinks] = React.useState([]);
    const [loaded, setLoaded] = React.useState(false);
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(null);
    const [profileData, setProfileData] = React.useState(null);
    const [profileLoaded, setProfileLoaded] = React.useState(false);
    const [confirmDeleteProfile, setConfirmDeleteProfile] = React.useState(false);
    const [profileBusy, setProfileBusy] = React.useState(null);
    const [profileActionError, setProfileActionError] = React.useState(null);
    const [profileNotice, setProfileNotice] = React.useState(null);
    const [confirmDeleteAccount, setConfirmDeleteAccount] = React.useState(false);
    const [deletingAccount, setDeletingAccount] = React.useState(false);
    const [deleteAccountError, setDeleteAccountError] = React.useState(null);
    const [sessionBusy, setSessionBusy] = React.useState(false);
    const [sessionError, setSessionError] = React.useState(null);
    const [exportBusy, setExportBusy] = React.useState(false);
    const [exportError, setExportError] = React.useState(null);
    const [savingAvatar, setSavingAvatar] = React.useState(false);
    const [avatarError, setAvatarError] = React.useState(null);
    const [copiedUuid, setCopiedUuid] = React.useState(null);

    React.useEffect(() => {
        if (!session.checked) return;
        if (!session.user) {
            setLoaded(true);
            return;
        }
        fetch('/api/v2/mod/link')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                setLinks(d.links || []);
                setLoaded(true);
            })
            .catch(() => {
                setLoaded(true);
            });
    }, [session.checked, session.user]);

    React.useEffect(() => {
        if (!session.checked) return;
        if (!session.user) {
            setProfileData(null);
            setProfileLoaded(true);
            return;
        }
        let active = true;
        fetch('/api/v2/account/profile')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((data) => {
                if (active) setProfileData(data);
            })
            .catch(() => {})
            .finally(() => {
                if (active) setProfileLoaded(true);
            });
        return () => {
            active = false;
        };
    }, [session.checked, session.user]);

    function unlink(uuid) {
        setBusy(uuid);
        setError(null);
        fetch('/api/v2/mod/link?uuid=' + encodeURIComponent(uuid), { method: 'DELETE' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then(() => setLinks((prev) => prev.filter((l) => l.uuid !== uuid)))
            .catch(() => setError(t('account.errors.disconnect')))
            .finally(() => setBusy(null));
    }

    // Short display form: enough of both ends to recognise the UUID; the copy
    // button hands out the full value.
    function shortUuid(uuid) {
        if (typeof uuid !== 'string' || uuid.length <= 14) return uuid;
        return `${uuid.slice(0, 8)}…${uuid.slice(-4)}`;
    }

    function copyUuid(uuid) {
        navigator.clipboard
            .writeText(uuid)
            .then(() => {
                setCopiedUuid(uuid);
                setTimeout(() => setCopiedUuid((current) => (current === uuid ? null : current)), 1500);
            })
            .catch(() => {});
    }

    function chooseAvatar(source) {
        if (!session.user || savingAvatar || source === session.user.avatarSource) return;
        setSavingAvatar(true);
        setAvatarError(null);
        fetch('/api/v2/account/avatar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source }),
        })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                session.setUser({ ...session.user, avatarUrl: d.avatarUrl, avatarSource: d.avatarSource });
                window.dispatchEvent(new CustomEvent('sts-avatar-updated', { detail: { avatarUrl: d.avatarUrl } }));
            })
            .catch(() => setAvatarError(t('account.errors.avatar')))
            .finally(() => setSavingAvatar(false));
    }

    // Validate the picked file client-side, then read it as a data URL for
    // the upload endpoint (which re-validates the bytes server-side).
    function uploadAvatarFile(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file || savingAvatar) return;
        if (!file.type || !file.type.startsWith('image/')) {
            setAvatarError(t('account.errors.imageOnly'));
            return;
        }
        if (file.size > MAX_AVATAR_BYTES) {
            setAvatarError(t('account.errors.imageTooLarge'));
            return;
        }
        const reader = new FileReader();
        reader.onload = () => uploadAvatar(reader.result);
        reader.onerror = () => setAvatarError(t('account.errors.upload'));
        reader.readAsDataURL(file);
    }

    function uploadAvatar(dataUrl) {
        setSavingAvatar(true);
        setAvatarError(null);
        fetch('/api/v2/account/avatars', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataUrl }),
        })
            .then((r) => (r.ok ? r.json() : Promise.reject(r)))
            .then((d) => {
                session.setUser({
                    ...session.user,
                    avatarUrl: d.avatarUrl,
                    avatarSource: d.avatarSource,
                    uploadedAvatars: d.uploadedAvatars,
                });
                window.dispatchEvent(new CustomEvent('sts-avatar-updated', { detail: { avatarUrl: d.avatarUrl } }));
            })
            .catch((err) => {
                if (err && err.status === 409) setAvatarError(t('account.errors.tooManyAvatars'));
                else setAvatarError(t('account.errors.upload'));
            })
            .finally(() => setSavingAvatar(false));
    }

    function removeAvatar(id) {
        if (savingAvatar) return;
        setSavingAvatar(true);
        setAvatarError(null);
        fetch(`/api/v2/account/avatars/${id}`, { method: 'DELETE' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((d) => {
                session.setUser({
                    ...session.user,
                    avatarUrl: d.avatarUrl,
                    avatarSource: d.avatarSource,
                    uploadedAvatars: d.uploadedAvatars,
                });
                window.dispatchEvent(new CustomEvent('sts-avatar-updated', { detail: { avatarUrl: d.avatarUrl } }));
            })
            .catch(() => setAvatarError(t('account.errors.avatar')))
            .finally(() => setSavingAvatar(false));
    }

    function deleteAccount() {
        setDeletingAccount(true);
        setDeleteAccountError(null);
        fetch('/api/v2/account/delete', { method: 'POST' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then(() => {
                window.location.href = '/';
            })
            .catch(() => setDeleteAccountError(t('account.errors.deleteAccount')))
            .finally(() => setDeletingAccount(false));
    }

    function signOutAllSessions() {
        setSessionBusy(true);
        setSessionError(null);
        fetch('/api/v2/account/sessions', { method: 'POST' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then(() => {
                window.location.href = '/';
            })
            .catch(() => setSessionError(t('account.errors.signOutSessions')))
            .finally(() => setSessionBusy(false));
    }

    function exportAccountData() {
        setExportBusy(true);
        setExportError(null);
        fetch('/api/v2/account/export')
            .then(async (response) => {
                if (!response.ok) throw new Error('HTTP ' + response.status);
                const blob = await response.blob();
                const disposition = response.headers.get('content-disposition') || '';
                const match = /filename="([^"]+)"/i.exec(disposition);
                const filename = match ? match[1] : 'sts-account-data.json';
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
                link.remove();
                URL.revokeObjectURL(url);
            })
            .catch(() => setExportError(t('account.errors.exportData')))
            .finally(() => setExportBusy(false));
    }

    function deletePublicProfile() {
        setProfileBusy('delete');
        setProfileActionError(null);
        setProfileNotice(null);
        fetch('/api/v2/account/profile', { method: 'DELETE' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((data) => {
                setProfileData(data);
                setConfirmDeleteProfile(false);
                setProfileNotice(t('profile.account.deleted'));
            })
            .catch(() => setProfileActionError(t('account.errors.deleteProfile')))
            .finally(() => setProfileBusy(null));
    }

    function restorePublicProfile() {
        setProfileBusy('restore');
        setProfileActionError(null);
        setProfileNotice(null);
        fetch('/api/v2/account/profile/restore', { method: 'POST' })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((data) => {
                setProfileData(data);
                setProfileNotice(t('profile.account.restored'));
            })
            .catch(() => setProfileActionError(t('profile.account.restoreError')))
            .finally(() => setProfileBusy(null));
    }

    if (!session.checked) {
        return (
            <Page variant="narrow" className={styles.settingsPage} data-page-motion-skeleton="">
                <div className={`${styles.sk} ${styles.skTitle}`} />
                <div className={styles.skTabRow}>
                    <div className={`${styles.sk} ${styles.skTab}`} />
                    <div className={`${styles.sk} ${styles.skTab}`} />
                    <div className={`${styles.sk} ${styles.skTab}`} />
                </div>
                <div className={`${styles.sk} ${styles.skCard}`} />
                <div className={`${styles.sk} ${styles.skCard}`} />
            </Page>
        );
    }

    return (
        <Page variant="narrow" className={styles.settingsPage}>
            <Title>{t('auth.myAccount')}</Title>
            <Tabs
                align="start"
                compact
                active="account"
                label={t('account.navigation')}
                linkComponent={Link}
                tabs={[
                    { key: 'account', label: t('auth.myAccount') },
                    { key: 'profile', label: t('profile.tab'), href: '/account/profile' },
                    { key: 'settings', label: t('settings.siteSettings'), href: '/settings' },
                ]}
            />
            {session.user ? (
                <Card as="section" className={styles.settingsCard}>
                    <h2 className={styles.cardTitle}>{t('account.linkedAccounts')}</h2>
                    <ul className={styles.linkList}>
                        <li className={styles.linkRow}>
                            {session.user.discordAvatarUrl || session.user.avatarUrl ? (
                                <img
                                    className={styles.mcAvatar}
                                    src={session.user.discordAvatarUrl || session.user.avatarUrl}
                                    alt=""
                                    width="32"
                                    height="32"
                                />
                            ) : null}
                            <span className={styles.linkMain}>
                                <span className={styles.rowValue}>
                                    {session.user.globalName || session.user.username}
                                </span>
                                <span className={styles.linkMeta}>
                                    <span className={styles.linkDate}>
                                        {session.user.stsCreatedAt
                                            ? `${t('account.created')} ${formatDateString(session.user.stsCreatedAt, {
                                                  spaceToT: true,
                                              })}`
                                            : ''}
                                    </span>
                                </span>
                            </span>
                        </li>
                    </ul>
                    {error && <ErrorText>{error}</ErrorText>}
                    {!loaded ? (
                        <ul className={styles.linkList} data-page-motion-skeleton="">
                            {Array.from({ length: 3 }).map((_, i) => (
                                <li key={i} className={styles.linkRow}>
                                    <div className={`${styles.sk} ${styles.skIcon}`} />
                                    <div className={`${styles.sk} ${styles.skLine}`} />
                                    <div className={`${styles.sk} ${styles.skLineShort}`} />
                                </li>
                            ))}
                        </ul>
                    ) : links.length === 0 ? (
                        <Muted>
                            {t('account.noLinkedProfiles.before')} <code>/sts link</code>{' '}
                            {t('account.noLinkedProfiles.after')}
                        </Muted>
                    ) : (
                        <ul className={styles.linkList}>
                            {links.map((link) => (
                                <li key={link.uuid} className={styles.linkRow}>
                                    {link.mcAvatar && (
                                        <img
                                            className={styles.mcAvatar}
                                            src={link.mcAvatar}
                                            alt=""
                                            width="32"
                                            height="32"
                                        />
                                    )}
                                    <span className={styles.linkMain}>
                                        <span className={styles.rowValue} title={link.mcName || link.uuid}>
                                            {link.mcName || link.uuid}
                                        </span>
                                        <span className={styles.linkMeta}>
                                            {link.mcName && (
                                                <span className={styles.uuidWrap}>
                                                    <code className={styles.uuidMuted} title={link.uuid}>
                                                        {shortUuid(link.uuid)}
                                                    </code>
                                                    <Button
                                                        size="sm"
                                                        className={styles.copyUuidButton}
                                                        onClick={() => copyUuid(link.uuid)}
                                                        aria-label={`${t('account.copyUuid')} ${link.uuid}`}
                                                        title={t('account.copyUuid')}
                                                    >
                                                        {copiedUuid === link.uuid
                                                            ? t('common.copied')
                                                            : t('common.copy')}
                                                    </Button>
                                                </span>
                                            )}
                                            <span className={styles.linkDate}>
                                                {t('account.linked')}{' '}
                                                {formatDateString(link.updated_at || link.created_at || '', {
                                                    spaceToT: true,
                                                })}
                                            </span>
                                        </span>
                                    </span>
                                    <Button
                                        variant="danger"
                                        size="sm"
                                        className={styles.unlinkButton}
                                        onClick={() => unlink(link.uuid)}
                                        disabled={busy === link.uuid}
                                    >
                                        {busy === link.uuid ? t('account.disconnecting') : t('account.disconnect')}
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            ) : (
                <Card as="section" className={styles.settingsCard}>
                    <h2 className={styles.cardTitle}>{t('account.linkedAccounts')}</h2>
                    <Muted>
                        <a
                            href={`/api/auth/discord/login?next=${encodeURIComponent('/account')}`}
                            className={styles.loginLink}
                        >
                            {t('auth.loginWithDiscord')}
                        </a>{' '}
                        {t('account.loginToManage')}
                    </Muted>
                </Card>
            )}

            {session.user && (
                <Card as="section" className={styles.settingsCard}>
                    <h2 className={styles.cardTitle}>{t('account.profilePicture')}</h2>
                    <Muted>{t('account.profilePictureHint')}</Muted>
                    <div className={styles.avatarChoices}>
                        <button
                            type="button"
                            className={`${styles.avatarChoice}${
                                avatarSource === 'discord' ? ` ${styles.avatarChoiceActive}` : ''
                            }`}
                            onClick={() => chooseAvatar('discord')}
                            disabled={savingAvatar}
                            aria-pressed={avatarSource === 'discord'}
                        >
                            {session.user.discordAvatarUrl ? (
                                <img src={session.user.discordAvatarUrl} alt="" width="48" height="48" />
                            ) : (
                                <span className={styles.avatarPlaceholder} aria-hidden="true" />
                            )}
                            <span className={styles.avatarChoiceLabel}>Discord</span>
                        </button>
                        <button
                            type="button"
                            className={`${styles.avatarChoice}${
                                avatarSource === 'minecraft' ? ` ${styles.avatarChoiceActive}` : ''
                            }`}
                            onClick={() => chooseAvatar('minecraft')}
                            disabled={savingAvatar || !session.user.minecraftAvatarUrl}
                            aria-pressed={avatarSource === 'minecraft'}
                        >
                            {session.user.minecraftAvatarUrl ? (
                                <img
                                    className={styles.avatarPixel}
                                    src={session.user.minecraftAvatarUrl}
                                    alt=""
                                    width="48"
                                    height="48"
                                />
                            ) : (
                                <span className={styles.avatarPlaceholder} aria-hidden="true" />
                            )}
                            <span className={styles.avatarChoiceLabel}>Minecraft</span>
                        </button>
                        {(session.user.uploadedAvatars || []).map((avatar) => {
                            const source = `upload:${avatar.id}`;
                            const active = avatarSource === source;
                            return (
                                <div key={avatar.id} className={styles.avatarChoiceWrap}>
                                    <button
                                        type="button"
                                        className={`${styles.avatarChoice}${
                                            active ? ` ${styles.avatarChoiceActive}` : ''
                                        }`}
                                        onClick={() => chooseAvatar(source)}
                                        disabled={savingAvatar}
                                        aria-pressed={active}
                                    >
                                        <img src={avatar.url} alt="" width="48" height="48" />
                                        <span className={styles.avatarChoiceLabel}>{t('account.uploadedAvatar')}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.avatarRemove}
                                        onClick={() => removeAvatar(avatar.id)}
                                        disabled={savingAvatar}
                                        aria-label={t('account.removeAvatar')}
                                        title={t('account.removeAvatar')}
                                    >
                                        ✕
                                    </button>
                                </div>
                            );
                        })}
                        {(session.user.uploadedAvatars || []).length < MAX_UPLOADED_AVATARS && (
                            <label className={styles.avatarChoice}>
                                <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/gif,image/webp"
                                    className={styles.avatarFileInput}
                                    onChange={uploadAvatarFile}
                                    disabled={savingAvatar}
                                />
                                <span className={styles.avatarUploadPlus} aria-hidden="true">
                                    +
                                </span>
                                <span className={styles.avatarChoiceLabel}>{t('account.uploadAvatar')}</span>
                            </label>
                        )}
                    </div>
                    <Muted>{t('account.uploadAvatarHint')}</Muted>
                    {!session.user.minecraftAvatarUrl && <Muted>{t('account.linkAvatarHint')}</Muted>}
                    {avatarError && <ErrorText>{avatarError}</ErrorText>}
                </Card>
            )}

            {session.user && (
                <Card as="section" className={styles.settingsCard}>
                    <h2 className={styles.cardTitle}>{t('account.controlsTitle')}</h2>
                    <div className={styles.dangerBlock}>
                        <h3 className={styles.dangerBlockTitle}>{t('account.sessionsTitle')}</h3>
                        <Muted>{t('account.sessionsDescription')}</Muted>
                        {sessionError && <ErrorText>{sessionError}</ErrorText>}
                        <Button className={styles.controlButton} onClick={signOutAllSessions} disabled={sessionBusy}>
                            {sessionBusy ? t('account.signingOutSessions') : t('account.signOutSessions')}
                        </Button>
                    </div>
                    <div className={styles.dangerBlock}>
                        <h3 className={styles.dangerBlockTitle}>{t('account.exportTitle')}</h3>
                        <Muted>{t('account.exportDescription')}</Muted>
                        {exportError && <ErrorText>{exportError}</ErrorText>}
                        <Button className={styles.controlButton} onClick={exportAccountData} disabled={exportBusy}>
                            {exportBusy ? t('account.exportingData') : t('account.exportData')}
                        </Button>
                    </div>
                </Card>
            )}

            {session.user && (
                <Card as="section" className={`${styles.settingsCard} ${styles.dangerCard}`}>
                    <h2 className={styles.cardTitle}>{t('account.dangerZone')}</h2>

                    <div className={styles.dangerBlock}>
                        <h3 className={styles.dangerBlockTitle}>{t('account.deleteProfileTitle')}</h3>
                        <Muted>{t('account.deleteProfileDescription')}</Muted>
                        {profileNotice && <SuccessText>{profileNotice}</SuccessText>}
                        {profileActionError && <ErrorText>{profileActionError}</ErrorText>}
                        {!profileLoaded ? (
                            <Muted>{t('profile.account.loading')}</Muted>
                        ) : profileData && profileData.profile ? (
                            !confirmDeleteProfile ? (
                                <Button
                                    variant="danger"
                                    className={styles.deleteButton}
                                    onClick={() => setConfirmDeleteProfile(true)}
                                    disabled={profileBusy === 'delete'}
                                >
                                    {t('account.deleteProfile')}
                                </Button>
                            ) : (
                                <div className={styles.confirmRow}>
                                    <Button
                                        variant="danger"
                                        className={styles.deleteButton}
                                        onClick={deletePublicProfile}
                                        disabled={profileBusy === 'delete'}
                                    >
                                        {profileBusy === 'delete'
                                            ? t('account.deletingProfile')
                                            : t('account.confirmDeleteProfile')}
                                    </Button>
                                    <Button
                                        onClick={() => setConfirmDeleteProfile(false)}
                                        disabled={profileBusy === 'delete'}
                                    >
                                        {t('common.cancel')}
                                    </Button>
                                </div>
                            )
                        ) : profileData && profileData.deleted ? (
                            <div className={styles.profileDeleted}>
                                <p className={styles.profileDeletedTitle}>
                                    {t('profile.account.deletedTitle').replace('{name}', profileData.deleted.name)}
                                </p>
                                <Muted>
                                    {t('profile.account.deletedHint').replace(
                                        '{days}',
                                        String(profileData.restoreDays || 30)
                                    )}
                                </Muted>
                                {profileData.deleted.restoreUntil && (
                                    <Muted>
                                        {t('profile.account.restoreUntil').replace(
                                            '{date}',
                                            String(profileData.deleted.restoreUntil).slice(0, 10)
                                        )}
                                    </Muted>
                                )}
                                <div className={styles.profileActions}>
                                    <Button onClick={restorePublicProfile} disabled={profileBusy === 'restore'}>
                                        {profileBusy === 'restore'
                                            ? t('profile.account.restoring')
                                            : t('profile.account.restore')}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <Muted>{t('account.noProfile')}</Muted>
                        )}
                    </div>

                    <div className={styles.dangerBlock}>
                        <h3 className={styles.dangerBlockTitle}>{t('account.deleteAccountTitle')}</h3>
                        <Muted>{t('account.deleteAccountDescription')}</Muted>
                        {deleteAccountError && <ErrorText>{deleteAccountError}</ErrorText>}
                        {!confirmDeleteAccount ? (
                            <Button
                                variant="danger"
                                className={styles.deleteButton}
                                onClick={() => setConfirmDeleteAccount(true)}
                                disabled={deletingAccount}
                            >
                                {t('account.deleteAccount')}
                            </Button>
                        ) : (
                            <div className={styles.confirmRow}>
                                <Button
                                    variant="danger"
                                    className={styles.deleteButton}
                                    onClick={deleteAccount}
                                    disabled={deletingAccount}
                                >
                                    {deletingAccount ? t('account.deletingAccount') : t('account.confirmDeleteAccount')}
                                </Button>
                                <Button onClick={() => setConfirmDeleteAccount(false)} disabled={deletingAccount}>
                                    {t('common.cancel')}
                                </Button>
                            </div>
                        )}
                    </div>
                </Card>
            )}
        </Page>
    );
}
