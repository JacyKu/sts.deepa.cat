'use client';

import React from 'react';
import styles from '../styles/CharmEval.module.css';
import { Button, ErrorText, Page, Title } from './ui';

const API_BASE = '/api/v2/charm-eval';
const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const MAX_CONFIG_BYTES = 1024 * 1024;
const MAX_CHARMS_BYTES = 4 * 1024 * 1024;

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

function parseConfigText(text) {
    const weights = {};
    const errors = [];
    let charmPower = 15;
    let section = null;

    const lines = String(text || '')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/);

    lines.forEach((raw, index) => {
        const lineNo = index + 1;
        let line = raw.trim();
        if (!line || line.startsWith('#')) return;

        const commentAt = line.indexOf('#');
        if (commentAt >= 0) line = line.slice(0, commentAt).trim();
        if (!line) return;

        if (line.startsWith('[') && line.endsWith(']')) {
            section = line.slice(1, -1).trim().toLowerCase();
            if (!['weights', 'general', 'config'].includes(section)) {
                errors.push(`Line ${lineNo}: unsupported section [${section}].`);
            }
            return;
        }

        const eq = line.indexOf('=');
        if (eq <= 0) {
            errors.push(`Line ${lineNo}: expected key = value.`);
            return;
        }

        const key = line.slice(0, eq).trim();
        const value = line.slice(eq + 1).trim();

        if (section === 'weights') {
            if (!/^[A-Za-z0-9_]+$/.test(key)) {
                errors.push(`Line ${lineNo}: invalid effect key "${key}".`);
                return;
            }
            if (!/^-?\d+$/.test(value)) {
                errors.push(`Line ${lineNo}: weight for ${key} must be a whole number.`);
                return;
            }
            const num = Number(value);
            if (!Number.isSafeInteger(num) || num < INT32_MIN || num > INT32_MAX) {
                errors.push(`Line ${lineNo}: weight for ${key} is outside the allowed integer range.`);
                return;
            }
            weights[key] = num;
            return;
        }

        if (!section || section === 'general' || section === 'config') {
            if (key === 'charm_power') {
                if (!/^\d+$/.test(value)) {
                    errors.push(`Line ${lineNo}: charm_power must be a whole number.`);
                    return;
                }
                const num = Number(value);
                if (!Number.isInteger(num) || num < 0 || num > 15) {
                    errors.push(`Line ${lineNo}: charm_power must be from 0 to 15.`);
                    return;
                }
                charmPower = num;
                return;
            }

            // Flat effect = weight lines without a section header are accepted as weights.
            if (!/^[A-Za-z0-9_]+$/.test(key)) {
                errors.push(`Line ${lineNo}: invalid effect key "${key}".`);
                return;
            }
            if (!/^-?\d+$/.test(value)) {
                errors.push(`Line ${lineNo}: weight for ${key} must be a whole number.`);
                return;
            }
            const num = Number(value);
            if (!Number.isSafeInteger(num) || num < INT32_MIN || num > INT32_MAX) {
                errors.push(`Line ${lineNo}: weight for ${key} is outside the allowed integer range.`);
                return;
            }
            weights[key] = num;
            return;
        }
    });

    if (errors.length === 0) {
        const keys = Object.keys(weights);
        if (keys.length === 0) {
            errors.push('Config must include at least one effect weight.');
        } else if (!keys.some((key) => weights[key] !== 0)) {
            errors.push('Config must include at least one effect with a non-zero weight.');
        }
    }

    return { charmPower, weights, errors, weightCount: Object.keys(weights).length };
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

const ANSI_ESC_RE = /\u001b\[([0-9;]*)m/g;

const ANSI_BASIC_COLORS = {
    30: '#000000',
    31: '#cd3131',
    32: '#0dbc79',
    33: '#e5e510',
    34: '#2472c8',
    35: '#bc3fbc',
    36: '#11a8cd',
    37: '#e5e5e5',
    90: '#767676',
    91: '#f14c4c',
    92: '#23d18b',
    93: '#f5f543',
    94: '#3b8eea',
    95: '#d670d6',
    96: '#29b8db',
    97: '#ffffff',
};

function parseAnsiSegments(text) {
    const segments = [];
    let lastIndex = 0;
    let style = { color: null, bold: false, dim: false, italic: false, underline: false };
    let match = ANSI_ESC_RE.exec(text);

    while (match) {
        if (match.index > lastIndex) {
            segments.push({ text: text.slice(lastIndex, match.index), ...style });
        }

        const codes = match[1] === '' ? [0] : match[1].split(';').map(Number);
        for (let i = 0; i < codes.length; i += 1) {
            const code = codes[i];
            if (code === 0) {
                style = { color: null, bold: false, dim: false, italic: false, underline: false };
            } else if (code === 1) {
                style = { ...style, bold: true };
            } else if (code === 2) {
                style = { ...style, dim: true };
            } else if (code === 3) {
                style = { ...style, italic: true };
            } else if (code === 4) {
                style = { ...style, underline: true };
            } else if (code === 22) {
                style = { ...style, bold: false, dim: false };
            } else if (code === 23) {
                style = { ...style, italic: false };
            } else if (code === 24) {
                style = { ...style, underline: false };
            } else if (code === 39) {
                style = { ...style, color: null };
            } else if (ANSI_BASIC_COLORS[code]) {
                style = { ...style, color: ANSI_BASIC_COLORS[code] };
            } else if (code === 38) {
                if (codes[i + 1] === 2 && i + 4 < codes.length) {
                    const r = codes[i + 2];
                    const g = codes[i + 3];
                    const b = codes[i + 4];
                    if ([r, g, b].every((value) => Number.isInteger(value) && value >= 0 && value <= 255)) {
                        style = { ...style, color: `rgb(${r}, ${g}, ${b})` };
                    }
                    i += 4;
                } else if (codes[i + 1] === 5 && i + 2 < codes.length) {
                    const paletteIndex = codes[i + 2];
                    if (Number.isInteger(paletteIndex) && paletteIndex >= 0 && paletteIndex <= 255) {
                        style = { ...style, color: `rgb(${ansi256ToRgb(paletteIndex).join(', ')})` };
                    }
                    i += 2;
                }
            }
        }

        lastIndex = ANSI_ESC_RE.lastIndex;
        match = ANSI_ESC_RE.exec(text);
    }

    if (lastIndex < text.length) {
        segments.push({ text: text.slice(lastIndex), ...style });
    }
    return segments;
}

function ansi256ToRgb(index) {
    const basic = [
        [0, 0, 0],
        [205, 49, 49],
        [13, 188, 121],
        [229, 229, 16],
        [36, 114, 200],
        [188, 63, 188],
        [17, 168, 205],
        [229, 229, 229],
        [102, 102, 102],
        [241, 76, 76],
        [35, 209, 139],
        [245, 245, 67],
        [59, 142, 234],
        [214, 112, 214],
        [41, 184, 219],
        [255, 255, 255],
    ];
    if (index < 16) return basic[index];
    if (index >= 232) {
        const gray = 8 + (index - 232) * 10;
        return [gray, gray, gray];
    }
    const value = index - 16;
    const r = Math.floor(value / 36);
    const g = Math.floor((value % 36) / 6);
    const b = value % 6;
    const channel = (n) => (n === 0 ? 0 : 55 + n * 40);
    return [channel(r), channel(g), channel(b)];
}

function StatsBlock({ result }) {
    const ansi = typeof result.stats_ansi === 'string' ? result.stats_ansi : '';
    const plain = typeof result.stats_plain === 'string' ? result.stats_plain : '';
    const source = ansi || plain;
    if (!source) return null;

    const segments = ansi ? parseAnsiSegments(ansi) : [{ text: plain, color: null, bold: false, dim: false, italic: false, underline: false }];
    return (
        <pre className={styles.stats}>
            {segments.map((segment, index) => (
                <span
                    key={index}
                    style={{
                        color: segment.color || undefined,
                        fontWeight: segment.bold ? 600 : undefined,
                        fontStyle: segment.italic ? 'italic' : undefined,
                        textDecoration: segment.underline ? 'underline' : undefined,
                        opacity: segment.dim ? 0.75 : undefined,
                    }}
                >
                    {segment.text}
                </span>
            ))}
        </pre>
    );
}

function ResultCard({ result }) {
    const names = Array.isArray(result.charm_names) ? result.charm_names : [];
    return (
        <div className={styles.resultCard}>
            <div className={styles.resultMeta}>
                <span>{result.charm_power_used ?? 0} charm power</span>
                {typeof result.elapsed_ms === 'number' ? (
                    <span>{result.elapsed_ms.toFixed(2)} ms</span>
                ) : null}
            </div>
            {names.length > 0 ? (
                <ul className={styles.charmNames}>
                    {names.map((name, index) => (
                        <li key={`${name}-${index}`}>{name}</li>
                    ))}
                </ul>
            ) : null}
            <StatsBlock result={result} />
        </div>
    );
}

export default function CharmEvalPage() {
    const [configText, setConfigText] = React.useState('');
    const [configFileName, setConfigFileName] = React.useState('');
    const [charmText, setCharmText] = React.useState('');
    const [charmsFileName, setCharmsFileName] = React.useState('');
    const [error, setError] = React.useState('');
    const [status, setStatus] = React.useState('');
    const [running, setRunning] = React.useState(false);
    const [result, setResult] = React.useState(null);
    const runIdRef = React.useRef(0);

    React.useEffect(
        () => () => {
            runIdRef.current += 1;
        },
        []
    );

    const parsedConfig = React.useMemo(() => parseConfigText(configText), [configText]);
    const charmLines = React.useMemo(() => splitCharmLines(charmText), [charmText]);
    const charmStats = React.useMemo(() => inspectCharmLines(charmLines), [charmLines]);

    const readFile = (file, maxBytes, tooLargeMessage, onLoaded) => {
        if (file.size > maxBytes) {
            setError(tooLargeMessage);
            return;
        }
        file.text()
            .then((text) => {
                onLoaded(text, file.name);
                setError('');
                setResult(null);
            })
            .catch(() => setError('Unable to read that file.'));
    };

    const handleConfigFile = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        readFile(
            file,
            MAX_CONFIG_BYTES,
            'That config file is too large. Config files should be well under 1 MB.',
            (text, name) => {
                setConfigText(text);
                setConfigFileName(name);
            }
        );
    };

    const handleCharmsFile = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        readFile(
            file,
            MAX_CHARMS_BYTES,
            'That charm data file is too large. Charm data files should be well under 4 MB.',
            (text, name) => {
                setCharmText(text);
                setCharmsFileName(name);
            }
        );
    };

    const configReady = Boolean(configText.trim()) && parsedConfig.errors.length === 0;
    const charmsReady = Boolean(charmText.trim()) && charmLines.length > 0;

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (running || !configReady || !charmsReady) return;

        const runId = runIdRef.current + 1;
        runIdRef.current = runId;
        setRunning(true);
        setError('');
        setResult(null);
        setStatus('Submitting…');

        try {
            const body = {
                charm_power: parsedConfig.charmPower,
                weights: parsedConfig.weights,
                charms: charmLines,
            };

            const submitResponse = await fetch(`${API_BASE}/jobs/evaluate`, {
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
                    setStatus('Evaluating…');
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
                        setResult(resultData.result ?? resultData);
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

    return (
        <Page className={styles.container}>
            <Title>Charm Evaluator</Title>

            <form className={styles.form} onSubmit={handleSubmit}>
                <div className={styles.uploadGrid}>
                    <div className={styles.uploadItem}>
                        <input
                            id="charm-eval-config"
                            type="file"
                            accept=".conf,.cfg,.ini,.txt,text/plain"
                            className={styles.hiddenFile}
                            onChange={handleConfigFile}
                        />
                        <label className={styles.uploadBox} htmlFor="charm-eval-config">
                            <span className={styles.uploadLabel}>
                                {configFileName || 'Upload config'}
                            </span>
                            <span className={styles.uploadMeta}>
                                {configFileName
                                    ? configReady
                                        ? `${parsedConfig.charmPower} power · ${parsedConfig.weightCount} weights`
                                        : 'invalid config'
                                    : '.conf or weights'}
                            </span>
                        </label>
                        {configFileName && parsedConfig.errors.length > 0 ? (
                            <ErrorText className={styles.fileError}>
                                {parsedConfig.errors.slice(0, 3).join(' ')}
                            </ErrorText>
                        ) : null}
                        {configReady ? (
                            <details className={styles.preview}>
                                <summary>{parsedConfig.weightCount} weights</summary>
                                <div className={styles.previewList}>
                                    {Object.entries(parsedConfig.weights).map(([key, value]) => (
                                        <div className={styles.previewRow} key={key}>
                                            <span>{key}</span>
                                            <span>{value}</span>
                                        </div>
                                    ))}
                                </div>
                            </details>
                        ) : null}
                    </div>

                    <div className={styles.uploadItem}>
                        <input
                            id="charm-eval-charms"
                            type="file"
                            accept=".txt,text/plain"
                            className={styles.hiddenFile}
                            onChange={handleCharmsFile}
                        />
                        <label className={styles.uploadBox} htmlFor="charm-eval-charms">
                            <span className={styles.uploadLabel}>
                                {charmsFileName || 'Upload charms'}
                            </span>
                            <span className={styles.uploadMeta}>
                                {charmsFileName
                                    ? `${charmLines.length} lines · ${charmStats.entries} charms${
                                          charmStats.invalid > 0 ? ` · ${charmStats.invalid} invalid` : ''
                                      }`
                                    : '.txt'}
                            </span>
                        </label>
                    </div>
                </div>

                <div className={styles.runRow}>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={running || !configReady || !charmsReady}
                        className={styles.submitBtn}
                    >
                        {running ? 'Evaluating…' : 'Run evaluation'}
                    </Button>
                    {status ? (
                        <p className={styles.status} role="status" aria-live="polite">
                            {status}
                        </p>
                    ) : null}
                    {error ? <ErrorText className={styles.error}>{error}</ErrorText> : null}
                </div>
            </form>

            {result ? (
                <section className={styles.results}>
                    <ResultCard result={result} />
                </section>
            ) : null}
        </Page>
    );
}
