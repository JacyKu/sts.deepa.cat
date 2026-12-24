'use client';

import React from 'react';
import Link from 'next/link';
import { Badge, Button, Card, ErrorText, Muted, Page, Title } from './ui';
import styles from '../styles/Polls.module.css';
import itemsStyles from '../styles/Items.module.css';
import SpookyArt from './spookyArt';
import { useTranslation } from './useTranslation';
import { formatDateString } from '../utils/dateFormat';

function voteLabel(t, count) {
    return `${count} ${count === 1 ? t('polls.voteSingular') : t('polls.votes')}`;
}

export default function PollsPage() {
    const t = useTranslation();
    const [polls, setPolls] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [copiedId, setCopiedId] = React.useState(null);
    const copyTimer = React.useRef(null);
    React.useEffect(() => () => clearTimeout(copyTimer.current), []);

    React.useEffect(() => {
        let cancelled = false;
        fetch('/api/v2/polls')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
            .then((data) => {
                if (cancelled) return;
                setPolls(Array.isArray(data.polls) ? data.polls : []);
            })
            .catch(() => !cancelled && setError(t('polls.loadError')));
        return () => {
            cancelled = true;
        };
    }, [t]);

    function copyPollLink(event, poll) {
        event.preventDefault();
        event.stopPropagation();
        const url = `${window.location.origin}/polls/${poll.id}`;
        navigator.clipboard
            .writeText(url)
            .then(() => {
                setCopiedId(poll.id);
                if (copyTimer.current) clearTimeout(copyTimer.current);
                copyTimer.current = setTimeout(() => setCopiedId(null), 1500);
            })
            .catch(() => {});
    }

    const openPolls = (polls || []).filter((poll) => poll.status === 'open');
    const closedPolls = (polls || []).filter((poll) => poll.status !== 'open');

    function renderPoll(poll) {
        const open = poll.status === 'open';
        return (
            <Card as="article" className={styles.overviewCard} key={poll.id}>
                <div className={styles.overviewMain}>
                    <div className={styles.overviewHeading}>
                        <Link className={styles.pollLink} href={`/polls/${poll.id}`}>
                            {poll.title}
                        </Link>
                        <Badge variant={open ? 'success' : 'neutral'} className={styles.statusBadge}>
                            {open ? t('polls.open') : t('polls.closed')}
                        </Badge>
                    </div>
                    {poll.runAt ? (
                        <span className={styles.meta}>
                            {t('polls.attachedRun')}{' '}
                            {formatDateString(poll.runAt, { includeTime: true, utc: true })}
                        </span>
                    ) : null}
                    {!open && poll.winnerName ? (
                        <span className={styles.overviewMeta}>
                            {t('polls.winner')}: <b>{poll.winnerName}</b>
                        </span>
                    ) : null}
                    <span className={styles.meta}>
                        {voteLabel(t, poll.totalVotes)} · {poll.options.length}{' '}
                        {poll.options.length === 1 ? t('polls.optionSingular') : t('polls.optionPlural')}
                    </span>
                </div>
                <div className={styles.overviewActions}>
                    <Button as={Link} href={`/polls/${poll.id}`} size="sm" className={styles.viewPollButton}>
                        {t('polls.viewPoll')}
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        className={styles.copyLinkButton}
                        onClick={(event) => copyPollLink(event, poll)}
                    >
                        {copiedId === poll.id ? t('common.copied') : t('common.copyLink')}
                    </Button>
                </div>
            </Card>
        );
    }

    return (
        <Page as="div" className={itemsStyles.container}>
            <main className={itemsStyles.main}>
                <Title>
                    {t('polls.title')}{' '}
                    <Badge variant="accent" className={styles.experimentalBadge}>
                        {t('items.changes.experimental')}
                    </Badge>
                </Title>
                <Muted className={styles.overviewHint}>{t('polls.overviewHint')}</Muted>
                {error ? <ErrorText className={styles.error}>{error}</ErrorText> : null}
                {polls === null && !error ? (
                    <Muted>
                        <SpookyArt
                            name="spooky_assets_0010"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        {t('polls.loading')}
                    </Muted>
                ) : polls && polls.length === 0 ? (
                    <div className={itemsStyles.emptyState}>
                        <SpookyArt
                            name="spooky_assets_0011"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        <b>{t('polls.empty')}</b>
                    </div>
                ) : (
                    <div className={styles.stack}>
                        {openPolls.map((poll) => renderPoll(poll))}
                        {openPolls.length > 0 && closedPolls.length > 0 ? (
                            <Title as="h2" className={styles.sectionTitle}>
                                {t('polls.pastPolls')}
                            </Title>
                        ) : null}
                        {closedPolls.map((poll) => renderPoll(poll))}
                    </div>
                )}
            </main>
        </Page>
    );
}
