'use client';

import React from 'react';
import Link from 'next/link';
import { Badge, ErrorText, Muted, Page, Title } from './ui';
import styles from '../styles/Polls.module.css';
import itemsStyles from '../styles/Items.module.css';
import SpookyArt from './spookyArt';
import PollCard from './pollCard';
import { useTranslation } from './useTranslation';

export default function PollPage({ pollId }) {
    const t = useTranslation();
    const [poll, setPoll] = React.useState(null);
    const [viewer, setViewer] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [notFound, setNotFound] = React.useState(false);
    const [showRedX, setShowRedX] = React.useState(false);
    const redXTimeout = React.useRef(null);
    React.useEffect(() => () => clearTimeout(redXTimeout.current), []);

    function triggerRedX() {
        setShowRedX(true);
        if (redXTimeout.current) clearTimeout(redXTimeout.current);
        redXTimeout.current = setTimeout(() => setShowRedX(false), 1600);
    }

    React.useEffect(() => {
        let cancelled = false;
        setError(null);
        setNotFound(false);
        fetch(`/api/v2/polls/${encodeURIComponent(pollId)}`)
            .then(async (response) => {
                if (response.status === 404) {
                    if (!cancelled) {
                        setNotFound(true);
                        setPoll(null);
                    }
                    return null;
                }
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return response.json();
            })
            .then((data) => {
                if (!data || cancelled) return;
                setPoll(data.poll || null);
                setViewer(data.viewer || null);
            })
            .catch(() => !cancelled && setError(t('polls.loadError')));
        return () => {
            cancelled = true;
        };
    }, [pollId, t]);

    const updatePoll = React.useCallback((updated) => setPoll(updated), []);

    return (
        <Page as="div" className={itemsStyles.container}>
            <main className={itemsStyles.main}>
                <p className={styles.backRow}>
                    <Link className={styles.link} href="/polls">
                        ← {t('polls.backToPolls')}
                    </Link>
                </p>
                <Title>
                    {t('polls.title')}{' '}
                    <Badge variant="accent" className={styles.experimentalBadge}>
                        {t('items.changes.experimental')}
                    </Badge>
                </Title>
                {error ? <ErrorText className={styles.error}>{error}</ErrorText> : null}
                {!error && !poll && !notFound ? (
                    <Muted>
                        <SpookyArt
                            name="spooky_assets_0010"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        {t('polls.loading')}
                    </Muted>
                ) : null}
                {notFound && !error ? (
                    <div className={itemsStyles.emptyState}>
                        <SpookyArt
                            name="spooky_assets_0011"
                            width={128}
                            style={{ display: 'block', margin: '0 auto 10px' }}
                        />
                        <b>{t('polls.notFound')}</b>
                    </div>
                ) : null}
                {poll ? (
                    <div className={styles.stack}>
                        <PollCard
                            poll={poll}
                            viewer={viewer}
                            onUpdated={updatePoll}
                            onFiltered={triggerRedX}
                        />
                    </div>
                ) : null}
            </main>
            {showRedX && <img src="/images/redx.png" className={itemsStyles.redXOverlay} alt="" />}
        </Page>
    );
}
