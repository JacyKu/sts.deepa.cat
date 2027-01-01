'use client';

import React from 'react';
import styles from '../styles/CharmEval.module.css';
import { Badge, Button, ErrorText, Input, Muted, Page, Textarea, Title } from './ui';

const API_BASE = '/api/v2/charm-eval';
const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const MAX_EFFECT_RESULTS = 60;

function effectKey(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/ /g, '_');
}

function splitCharmLines(text) {
    return String(text || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}

function inspectCharmLines(lines) {
    let entries = 0;
    let invalid = 0;
    for (const line of lines) {
        const parts = line.split(';');
        if (parts.length === 5) entries += 1;
        else if (parts.length === 6) entries += 2;
        else invalid += 1;
    }
    return { entries, invalid };
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJson(response) {
    const text = await response.text();
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch {
        return { error: text };
    }
}

function formatAlgorithm(name) {
    if (name === 'fast') return 'Fast';
    if (name === 'naive') return 'Naive';
    return String(name || 'Result');
}

function ResultCard({ result, title }) {
    const names = Array.isArray(result.charm_names) ? result.charm_names : [];
    const utility = result.utility_string ?? result.utility;
    const stats = result.stats_plain || '';
    return (
        <div className={styles.resultCard}>
            <div className={styles.resultHead}>
                <h3 className={styles.resultTitle}>{title || formatAlgorithm(result.algorithm)}</h3>
                <Badge variant="accent">{formatAlgorithm(result.algorithm)}</Badge>
            </div>
            <div className={styles.utilityRow}>
                <span className={styles.utilityLabel}>Utility</span>
                <strong className={styles.utilityValue}>{utility ?? '—'}</strong>
            </div>
            <div className={styles.resultMeta}>
                <span>Charm power used: {result.charm_power_used ?? 0}</span>
                {typeof result.elapsed_ms === 'number' ? (
                    <span>Elapsed: {result.elapsed_ms.toFixed(2)} ms</span>
                ) : null}
            </div>
            <div className={styles.resultSection}>
                <span className={styles.subLabel}>Selected charms</span>
                {names.length > 0 ? (
                    <ul className={styles.charmNames}>
                        {names.map((name, index) => (
                            <li key={`${name}-${index}`}>{name}</li>
                        ))}
                    </ul>
                ) : (
                    <Muted>No charms selected.</Muted>
                )}
            </div>
            {stats ? (
                <div className={styles.resultSection}>
                    <span className={styles.subLabel}>Stats</span>
                    <pre className={styles.stats}>{stats}</pre>
                </div>
            ) : null}
        </div>
    );
}

export default function CharmEvalPage() {
    const [charmText, setCharmText] = React.useState('');
    const [charmPower, setCharmPower] = React.useState(15);
    const [mode, setMode] = React.useState('fast');
    const [forceNaive, setForceNaive] = React.useState(false);
    const [effects, setEffects] = React.useState([]);
    const [effectsLoading, setEffectsLoading] = React.useState(true);
    const [effectsError, setEffectsError] = React.useState('');
    const [effectSearch, setEffectSearch] = React.useState('');
    const [weights, setWeights] = React.useState({});
    const [error, setError] = React.useState('');
    const [status, setStatus] = React.useState('');
    const [running, setRunning] = React.useState(false);
    const [result, setResult] = React.useState(null);
    const fileInputRef = React.useRef(null);
    const runIdRef = React.useRef(0);

    React.useEffect(() => {
        let cancelled = false;
        fetch(`${API_BASE}/effects`)
            .then(async (response) => {
                const data = await readJson(response);
                if (!response.ok) throw new Error(data?.error || 'Unable to load charm effect metadata.');
                return Array.isArray(data) ? data : [];
            })
            .then((data) => {
                if (!cancelled) setEffects(data);
            })
            .catch((err) => {
                if (!cancelled) setEffectsError(err.message || 'Unable to load charm effect metadata.');
            })
            .finally(() => {
                if (!cancelled) setEffectsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    React.useEffect(
        () => () => {
            runIdRef.current += 1;
        },
        []
    );

    const effectByKey = React.useMemo(() => {
        const map = new Map();
        for (const effect of effects) {
            map.set(effectKey(effect.effectName), effect);
        }
        return map;
    }, [effects]);

    const charmLines = React.useMemo(() => splitCharmLines(charmText), [charmText]);
    const charmStats = React.useMemo(() => inspectCharmLines(charmLines), [charmLines]);
    const addedKeys = Object.keys(weights);

    const filteredEffects = React.useMemo(() => {
        const query = effectSearch.trim().toLowerCase();
        return effects
            .filter((effect) => {
                const key = effectKey(effect.effectName);
                if (key in weights) return false;
                if (!query) return true;
                return [effect.effectName, effect.ability, effect.tree, key].some((value) =>
                    String(value || '')
                        .toLowerCase()
                        .includes(query)
                );
            })
            .slice(0, MAX_EFFECT_RESULTS);
    }, [effects, effectSearch, weights]);

    const matchingCount = React.useMemo(() => {
        const query = effectSearch.trim().toLowerCase();
        return effects.filter((effect) => {
            const key = effectKey(effect.effectName);
            if (key in weights) return false;
            if (!query) return true;
            return [effect.effectName, effect.ability, effect.tree, key].some((value) =>
                String(value || '')
                    .toLowerCase()
                    .includes(query)
            );
        }).length;
    }, [effects, effectSearch, weights]);

    const addEffect = (key) => {
        setWeights((current) => (key in current ? current : { ...current, [key]: '100' }));
        setEffectSearch('');
    };

    const updateWeight = (key, value) => {
        setWeights((current) => ({ ...current, [key]: value }));
    };

    const removeWeight = (key) => {
        setWeights((current) => {
            const next = { ...current };
            delete next[key];
            return next;
        });
    };

    const clearWeights = () => {
        setWeights({});
    };

    const handleFile = (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.size > 4 * 1024 * 1024) {
            setError('That file is too large. Charm data files should be well under 4 MB.');
            event.target.value = '';
            return;
        }
        file.text()
            .then((text) => {
                setCharmText(text);
                setError('');
                setResult(null);
            })
            .catch(() => setError('Unable to read that file.'));
        event.target.value = '';
    };

    const validate = () => {
        if (charmLines.length === 0) return 'Add at least one charm data line.';
        const parsedWeights = {};
        let nonzero = false;
        for (const [key, raw] of Object.entries(weights)) {
            const text = String(raw ?? '').trim();
            if (!/^-?\d+$/.test(text)) {
                const label = effectByKey.get(key)?.effectName || key;
                return `Weight for ${label} must be a whole number.`;
            }
            const value = Number(text);
            if (!Number.isSafeInteger(value) || value < INT32_MIN || value > INT32_MAX) {
                const label = effectByKey.get(key)?.effectName || key;
                return `Weight for ${label} is outside the allowed integer range.`;
            }
            if (value !== 0) nonzero = true;
            parsedWeights[key] = value;
        }
        if (!nonzero) return 'Add at least one effect with a non-zero weight.';
        if (!Number.isInteger(charmPower) || charmPower < 0 || charmPower > 15) {
            return 'Charm power must be a whole number from 0 to 15.';
        }
        return null;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (running) return;
        const validationError = validate();
        if (validationError) {
            setError(validationError);
            setResult(null);
            return;
        }

        const parsedWeights = {};
        for (const [key, raw] of Object.entries(weights)) {
            parsedWeights[key] = Number(String(raw).trim());
        }

        const runId = runIdRef.current + 1;
        runIdRef.current = runId;
        setRunning(true);
        setError('');
        setResult(null);
        setStatus('Submitting evaluation…');

        try {
            const compare = mode === 'compare';
            const body = {
                charm_power: charmPower,
                weights: parsedWeights,
                charms: charmLines,
            };
            if (compare) {
                body.algorithms = ['fast', 'naive'];
                if (forceNaive) body.force_naive = true;
            } else {
                body.algorithm = mode;
            }

            const submitResponse = await fetch(`${API_BASE}/jobs/${compare ? 'compare' : 'evaluate'}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const submitData = await readJson(submitResponse);
            if (!submitResponse.ok) {
                throw new Error(submitData?.error || `Request failed (${submitResponse.status}).`);
            }
            const jobId = submitData.job_id;
            if (!jobId) throw new Error('The evaluator did not return a job id.');

            while (true) {
                await sleep(700);
                if (runIdRef.current !== runId) return;

                const statusResponse = await fetch(`${API_BASE}/jobs/${encodeURIComponent(jobId)}`);
                const statusData = await readJson(statusResponse);
                if (!statusResponse.ok) {
                    throw new Error(statusData?.error || `Status request failed (${statusResponse.status}).`);
                }
                if (statusData.status === 'queued') {
                    const position = statusData.queue_position;
                    setStatus(
                        typeof position === 'number' && position > 0
                            ? `Queued (position ${position})…`
                            : 'Queued…'
                    );
                    continue;
                }
                if (statusData.status === 'running') {
                    setStatus('Evaluating charms…');
                    continue;
                }
                if (statusData.status === 'failed') {
                    throw new Error(statusData.error || 'Evaluation failed.');
                }
                if (statusData.status === 'succeeded') {
                    const resultResponse = await fetch(
                        `${API_BASE}/jobs/${encodeURIComponent(jobId)}/result`
                    );
                    const resultData = await readJson(resultResponse);
                    if (!resultResponse.ok || resultData?.ok === false) {
                        throw new Error(resultData?.error || `Could not load result (${resultResponse.status}).`);
                    }
                    if (runIdRef.current === runId) {
                        setResult({
                            type: compare ? 'compare' : 'evaluate',
                            data: resultData.result ?? resultData,
                        });
                        setStatus('');
                    }
                    break;
                }
            }
        } catch (err) {
            if (runIdRef.current === runId) {
                setError(err.message || 'Charm evaluation failed.');
                setStatus('');
            }
        } finally {
            if (runIdRef.current === runId) {
                setRunning(false);
            }
        }
    };

    const compareData = result?.type === 'compare' ? result.data : null;
    const compareEntries = compareData ? Object.entries(compareData.results || {}) : [];

    return (
        <Page variant="medium">
            <Title>Charm Evaluator</Title>
            <Muted className={styles.lede}>
                Find the best charm combination for your build. Paste your charm data, choose which
                charm effects matter to you, and let the evaluator score every combination.
            </Muted>

            <form className={styles.form} onSubmit={handleSubmit}>
                <div className={styles.workspaceGrid}>
                    <section className={styles.panel}>
                        <div className={styles.panelHead}>
                            <h2 className={styles.panelTitle}>Charm data</h2>
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                Load .txt file
                            </Button>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".txt,text/plain"
                                className={styles.hiddenFile}
                                onChange={handleFile}
                            />
                        </div>
                        <label className={styles.label} htmlFor="charm-eval-charms">
                            One charm per line
                        </label>
                        <Textarea
                            id="charm-eval-charms"
                            className={styles.charmTextarea}
                            rows={11}
                            spellCheck={false}
                            value={charmText}
                            onChange={(event) => {
                                setCharmText(event.target.value);
                                setResult(null);
                            }}
                            placeholder={
                                "2;Demon's Vial of Potency;1;flamestrike_cooldown:flamestrike_range:flamestrike_fire_duration:flamestrike_knockback;-8.99:10.00:-3.00:20.00;-8.99:10.00:-2.00:40.00"
                            }
                        />
                        <div className={styles.hintRow}>
                            <span>
                                {charmLines.length} line{charmLines.length === 1 ? '' : 's'} ·{' '}
                                {charmStats.entries} charm entr{charmStats.entries === 1 ? 'y' : 'ies'}
                            </span>
                            {charmStats.invalid > 0 ? (
                                <span className={styles.warningText}>
                                    {charmStats.invalid} line{charmStats.invalid === 1 ? '' : 's'} in an
                                    unexpected format
                                </span>
                            ) : null}
                        </div>
                        <p className={styles.hint}>
                            Get charm data in-game with Flowey&apos;s Monumenta Addons and{' '}
                            <code>/fma copycharmdata</code>, then paste it here.
                        </p>
                    </section>

                    <section className={styles.panel}>
                        <h2 className={styles.panelTitle}>Evaluation settings</h2>
                        <div className={styles.field}>
                            <label className={styles.label} htmlFor="charm-eval-power">
                                Charm power
                            </label>
                            <Input
                                id="charm-eval-power"
                                type="number"
                                min={0}
                                max={15}
                                step={1}
                                value={charmPower}
                                onChange={(event) => {
                                    const value = Number(event.target.value);
                                    setCharmPower(Number.isFinite(value) ? value : 0);
                                }}
                            />
                        </div>
                        <div className={styles.field}>
                            <label className={styles.label} htmlFor="charm-eval-mode">
                                Algorithm
                            </label>
                            <select
                                id="charm-eval-mode"
                                className={styles.select}
                                value={mode}
                                onChange={(event) => setMode(event.target.value)}
                            >
                                <option value="fast">Fast</option>
                                <option value="naive">Naive</option>
                                <option value="compare">Compare fast vs naive</option>
                            </select>
                        </div>
                        {mode === 'compare' ? (
                            <label className={styles.checkboxRow}>
                                <input
                                    type="checkbox"
                                    checked={forceNaive}
                                    onChange={(event) => setForceNaive(event.target.checked)}
                                />
                                <span>Force naive comparison on large datasets</span>
                            </label>
                        ) : null}
                        <p className={styles.hint}>
                            Charm power is the maximum total charm power used by the selected charms.
                        </p>
                        <Button type="submit" variant="primary" disabled={running} className={styles.submitBtn}>
                            {running ? 'Evaluating…' : 'Run evaluation'}
                        </Button>
                        {status ? (
                            <p className={styles.status} role="status" aria-live="polite">
                                {status}
                            </p>
                        ) : null}
                        {error ? <ErrorText className={styles.error}>{error}</ErrorText> : null}
                    </section>
                </div>

                <section className={styles.panel}>
                    <div className={styles.panelHead}>
                        <h2 className={styles.panelTitle}>Effects and weights</h2>
                        {addedKeys.length > 0 ? (
                            <Button size="sm" variant="ghost" onClick={clearWeights}>
                                Clear weights
                            </Button>
                        ) : null}
                    </div>
                    <div className={styles.effectsGrid}>
                        <div>
                            <label className={styles.label} htmlFor="charm-eval-effect-search">
                                Add an effect
                            </label>
                            <Input
                                id="charm-eval-effect-search"
                                variant="search"
                                placeholder="Search effects, abilities, or trees"
                                value={effectSearch}
                                onChange={(event) => setEffectSearch(event.target.value)}
                            />
                            {effectsLoading ? (
                                <Muted className={styles.effectNote}>Loading effects…</Muted>
                            ) : effectsError ? (
                                <ErrorText className={styles.effectNote}>{effectsError}</ErrorText>
                            ) : (
                                <>
                                    <div className={styles.effectList}>
                                        {filteredEffects.length === 0 ? (
                                            <Muted className={styles.effectNote}>
                                                {matchingCount === 0 && effects.length > 0
                                                    ? 'No matching effects left to add.'
                                                    : 'No effects match this search.'}
                                            </Muted>
                                        ) : (
                                            filteredEffects.map((effect) => {
                                                const key = effectKey(effect.effectName);
                                                return (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        className={styles.effectOption}
                                                        onClick={() => addEffect(key)}
                                                    >
                                                        <span className={styles.effectName}>
                                                            {effect.effectName}
                                                        </span>
                                                        <span className={styles.effectMeta}>
                                                            {[effect.tree, effect.ability]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </span>
                                                        <span className={styles.effectAdd}>Add</span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                    <p className={styles.hint}>
                                        {matchingCount > filteredEffects.length
                                            ? `Showing ${filteredEffects.length} of ${matchingCount} matching effects. Refine the search to narrow the list.`
                                            : `${matchingCount} matching effect${matchingCount === 1 ? '' : 's'}.`}
                                    </p>
                                </>
                            )}
                        </div>

                        <div>
                            <span className={styles.label}>Weighted effects</span>
                            {addedKeys.length === 0 ? (
                                <Muted className={styles.effectNote}>
                                    No effects added yet. Add effects with positive weights to favor them,
                                    or negative weights to avoid them.
                                </Muted>
                            ) : (
                                <div className={styles.weightList}>
                                    {addedKeys.map((key) => {
                                        const effect = effectByKey.get(key);
                                        return (
                                            <div className={styles.weightRow} key={key}>
                                                <div className={styles.weightInfo}>
                                                    <span className={styles.effectName}>
                                                        {effect?.effectName || key}
                                                    </span>
                                                    {effect?.tree || effect?.ability ? (
                                                        <span className={styles.effectMeta}>
                                                            {[effect?.tree, effect?.ability]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <Input
                                                    className={styles.weightInput}
                                                    type="number"
                                                    step={1}
                                                    value={weights[key]}
                                                    aria-label={`Weight for ${
                                                        effect?.effectName || key
                                                    }`}
                                                    onChange={(event) =>
                                                        updateWeight(key, event.target.value)
                                                    }
                                                />
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() => removeWeight(key)}
                                                    aria-label={`Remove ${
                                                        effect?.effectName || key
                                                    }`}
                                                >
                                                    Remove
                                                </Button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            <p className={styles.hint}>
                                Higher weights put more importance on an effect. Use negative weights to
                                prefer lower values.
                            </p>
                        </div>
                    </div>
                </section>
            </form>

            {result ? (
                <section className={styles.panel}>
                    <h2 className={styles.panelTitle}>Results</h2>
                    {compareData ? (
                        <>
                            <div className={styles.compareSummary}>
                                <div className={styles.summaryItem}>
                                    <span className={styles.summaryLabel}>Best utility</span>
                                    <strong className={styles.summaryValue}>
                                        {compareData.utility_string ?? '—'}
                                    </strong>
                                </div>
                                <div className={styles.summaryItem}>
                                    <span className={styles.summaryLabel}>Active charms</span>
                                    <strong className={styles.summaryValue}>
                                        {compareData.active_charms ?? 0}
                                    </strong>
                                </div>
                                <div className={styles.summaryItem}>
                                    <span className={styles.summaryLabel}>Algorithms match</span>
                                    <Badge variant={compareData.match ? 'success' : 'danger'}>
                                        {compareData.match ? 'Yes' : 'No'}
                                    </Badge>
                                </div>
                            </div>
                            <div className={styles.resultList}>
                                {compareEntries.map(([algorithm, entry]) => {
                                    if (entry?.skipped) {
                                        return (
                                            <div className={styles.resultCard} key={algorithm}>
                                                <div className={styles.resultHead}>
                                                    <h3 className={styles.resultTitle}>
                                                        {formatAlgorithm(algorithm)}
                                                    </h3>
                                                    <Badge variant="warning">Skipped</Badge>
                                                </div>
                                                <p className={styles.reasonText}>
                                                    {entry.reason || 'This algorithm was skipped.'}
                                                </p>
                                            </div>
                                        );
                                    }
                                    return (
                                        <ResultCard
                                            key={algorithm}
                                            result={entry}
                                            title={formatAlgorithm(algorithm)}
                                        />
                                    );
                                })}
                                {compareEntries.length === 0 ? (
                                    <Muted>No algorithm results were returned.</Muted>
                                ) : null}
                            </div>
                        </>
                    ) : (
                        <ResultCard result={result.data} title="Best combination" />
                    )}
                </section>
            ) : null}
        </Page>
    );
}
