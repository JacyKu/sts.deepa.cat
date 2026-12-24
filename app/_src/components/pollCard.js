'use client';

import React from 'react';
import { Badge, Button, Card, ErrorText, Input, Muted, SuccessText } from './ui';
import styles from '../styles/Polls.module.css';
import { useTranslation } from './useTranslation';
import { formatDateString } from '../utils/dateFormat';
import { filterBadWords } from '../utils/badWords';

function percent(votes, total) {
    return total > 0 ? Math.round((votes / total) * 100) : 0;
}

function voteLabel(t, count) {
    return `${count} ${count === 1 ? t('polls.voteSingular') : t('polls.votes')}`;
}

export default function PollCard({ poll: initial, viewer, onUpdated, onFiltered }) {
    const t = useTranslation();
    const [poll, setPoll] = React.useState(initial);
    React.useEffect(() => {
        setPoll(initial);
    }, [initial]);
    const [copied, setCopied] = React.useState(false);
    const copyTimer = React.useRef(null);
    React.useEffect(() => () => clearTimeout(copyTimer.current), []);
    const [name, setName] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const [notice, setNotice] = React.useState(null);
    // The option id whose "delete" confirmation is open, or null.
    const [confirming, setConfirming] = React.useState(null);
    const open = poll.status === 'open';
    const total = poll.totalVotes;

    function copyLink() {
        const url = `${window.location.origin}/polls/${poll.id}`;
        navigator.clipboard
            .writeText(url)
            .then(() => {
                setCopied(true);
                if (copyTimer.current) clearTimeout(copyTimer.current);
                copyTimer.current = setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => {});
    }

    async function send(url, body) {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error((data && data.error) || 'HTTP ' + response.status);
            if (data && data.poll) {
                setPoll(data.poll);
                onUpdated(data.poll);
            }
            return true;
        } catch (e) {
            setError(e.message);
            return false;
        } finally {
            setBusy(false);
        }
    }

    async function suggest(event) {
        event.preventDefault();
        const value = name.trim();
        if (!value) return;
        if (await send(`/api/v2/polls/${poll.id}/options`, { name: value })) {
            setName('');
            setNotice(t('polls.suggested'));
        }
    }

    // Withdraw the caller's own suggested name (after the inline confirm).
    async function removeOption(optionId) {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const response = await fetch(`/api/v2/polls/${poll.id}/options/${optionId}`, { method: 'DELETE' });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error((data && data.error) || 'HTTP ' + response.status);
            if (data && data.poll) {
                setPoll(data.poll);
                onUpdated(data.poll);
            }
            setConfirming(null);
            setNotice(t('polls.optionDeleted'));
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Card as="article" className={styles.pollCard}>
            <div className={styles.pollHead}>
                <span className={styles.pollTitle}>{poll.title}</span>
                <Badge variant={open ? 'success' : 'neutral'} className={styles.statusBadge}>
                    {open ? t('polls.open') : t('polls.closed')}
                </Badge>
                {poll.runAt ? (
                    <span className={styles.meta}>
                        {t('polls.attachedRun')} {formatDateString(poll.runAt, { includeTime: true, utc: true })}
                    </span>
                ) : null}
                <Button type="button" size="sm" className={styles.copyLinkButton} onClick={copyLink}>
                    {copied ? t('common.copied') : t('common.copyLink')}
                </Button>
            </div>
            {!open && poll.winnerName ? (
                <p className={styles.winner}>
                    {t('polls.winner')}: <b>{poll.winnerName}</b>
                </p>
            ) : null}
            <div className={styles.optionList}>
                {poll.options.map((option) => {
                    const pct = percent(option.votes, total);
                    const classes = [styles.optionRow];
                    if (option.mine) classes.push(styles.optionMine);
                    if (option.id === poll.winnerOptionId) classes.push(styles.optionWinner);
                    const canDelete = open && viewer && option.submittedBy === viewer.id;
                    return (
                        <div key={option.id} className={styles.optionRowWrap}>
                            <button
                                type="button"
                                className={classes.join(' ')}
                                style={{ '--pct': `${pct}%` }}
                                disabled={!open || busy}
                                onClick={() => send(`/api/v2/polls/${poll.id}/vote`, { optionId: option.id })}
                                title={open ? t('polls.voteHint') : undefined}
                            >
                                <span className={styles.optionName}>
                                    {option.name}
                                    {option.mine ? (
                                        <span className={styles.optionTag}>({t('polls.yourVote')})</span>
                                    ) : null}
                                </span>
                                <span className={styles.optionVotes}>
                                    {voteLabel(t, option.votes)} · {pct}%
                                </span>
                            </button>
                            {canDelete ? (
                                confirming === option.id ? (
                                    <span className={styles.deleteConfirm}>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="danger"
                                            className={styles.confirmDelete}
                                            disabled={busy}
                                            onClick={() => removeOption(option.id)}
                                        >
                                            {t('common.delete')}
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            className={styles.confirmCancel}
                                            disabled={busy}
                                            onClick={() => setConfirming(null)}
                                        >
                                            {t('common.cancel')}
                                        </Button>
                                    </span>
                                ) : (
                                    <Button
                                        type="button"
                                        size="sm"
                                        className={styles.optionDelete}
                                        disabled={busy}
                                        title={t('polls.deleteOption')}
                                        aria-label={`${t('polls.deleteOption')}: ${option.name}`}
                                        onClick={() => setConfirming(option.id)}
                                    >
                                        ×
                                    </Button>
                                )
                            ) : null}
                        </div>
                    );
                })}
                {poll.options.length === 0 ? <Muted>{t('polls.noOptions')}</Muted> : null}
            </div>
            <div className={styles.pollFoot}>
                <span className={styles.meta}>{voteLabel(t, total)}</span>
                {open ? (
                    viewer ? (
                        <form className={styles.suggestForm} onSubmit={suggest}>
                            <Input
                                className={styles.input}
                                value={name}
                                maxLength={50}
                                placeholder={t('polls.suggestPlaceholder')}
                                aria-label={t('polls.suggestPlaceholder')}
                                onChange={(e) => {
                                    const { cleaned, found } = filterBadWords(e.target.value);
                                    if (found) onFiltered();
                                    setName(cleaned);
                                }}
                            />
                            <Button type="submit" className={styles.submit} disabled={busy || !name.trim()}>
                                {t('polls.suggest')}
                            </Button>
                        </form>
                    ) : (
                        <span className={styles.meta}>
                            <a
                                href={`/api/auth/discord/login?next=${encodeURIComponent(`/polls/${poll.id}`)}`}
                                className={styles.link}
                            >
                                {t('polls.signIn')}
                            </a>{' '}
                            {t('polls.signInHint')}
                        </span>
                    )
                ) : null}
            </div>
            {error ? <ErrorText className={styles.error}>{error}</ErrorText> : null}
            {notice ? <SuccessText className={styles.notice}>{notice}</SuccessText> : null}
        </Card>
    );
}
