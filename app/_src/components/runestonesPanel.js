'use client';

import React from 'react';
import Select from 'react-select';
import styles from '../styles/Moderation.module.css';
import { Badge, Button, ErrorText, Muted, selectStyles, selectTheme } from './ui';

const DEFAULT_LOCAL_CROP = { x: 18 / 304, y: 18 / 416, width: 268 / 304, height: 208 / 416 };

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function normalizeCrop(next) {
    const width = clamp(Number(next.width) || 0.02, 0.02, 1);
    const height = clamp(Number(next.height) || 0.02, 0.02, 1);
    return {
        x: clamp(Number(next.x) || 0, 0, 1 - width),
        y: clamp(Number(next.y) || 0, 0, 1 - height),
        width,
        height,
    };
}

export default function RunestonesPanel({ t }) {
    const [status, setStatus] = React.useState(null);
    const [cards, setCards] = React.useState([]);
    const [cardId, setCardId] = React.useState('');
    const [variant, setVariant] = React.useState(0);
    const [crop, setCrop] = React.useState(null);
    const [selectedFile, setSelectedFile] = React.useState(null);
    const [loading, setLoading] = React.useState(true);
    const [busy, setBusy] = React.useState('');
    const [error, setError] = React.useState('');
    const [notice, setNotice] = React.useState('');
    const [sourceNonce, setSourceNonce] = React.useState(0);
    const [altFile, setAltFile] = React.useState(null);
    const [altLabel, setAltLabel] = React.useState('');
    const [altFullCard, setAltFullCard] = React.useState(false);
    const [altBusy, setAltBusy] = React.useState('');
    const fileInputRef = React.useRef(null);
    const altFileInputRef = React.useRef(null);
    const dragRef = React.useRef(null);

    const loadStatus = React.useCallback(async () => {
        try {
            const response = await fetch('/api/v2/moderation/runestones');
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            setStatus(data);
            return data;
        } catch (err) {
            setError(err.message || t('moderation.error'));
            return null;
        }
    }, [t]);

    React.useEffect(() => {
        let cancelled = false;
        setLoading(true);
        loadStatus().finally(() => {
            if (!cancelled) setLoading(false);
        });
        fetch('/api/v2/runestones/cards')
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (cancelled || !data) return;
                const list = Array.isArray(data.cards) ? data.cards : [];
                setCards(list);
                if (list.length) setCardId((current) => current || String(list[0].id));
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [loadStatus]);

    const sourceList = cardId && status?.sources ? status.sources[cardId] || [] : [];
    const selectedSource =
        sourceList.find((source) => Number(source.variant) === Number(variant)) || sourceList[0] || null;
    const sourceWidth = selectedSource?.width || 304;
    const sourceHeight = selectedSource?.height || 416;

    React.useEffect(() => {
        if (!cardId) return;
        const sources = status?.sources?.[cardId] || [];
        const saved = status?.positions?.[cardId];
        const savedVariantExists = saved && sources.some((source) => Number(source.variant) === Number(saved.variant));
        const nextVariant = savedVariantExists ? Number(saved.variant) : (sources[0]?.variant ?? 0);
        setVariant(nextVariant);
        if (saved && savedVariantExists) {
            setCrop({ x: saved.x, y: saved.y, width: saved.width, height: saved.height });
        } else {
            setCrop(status?.defaultCrop || DEFAULT_LOCAL_CROP);
        }
    }, [cardId, status?.version, status?.positions, status?.sources, status?.defaultCrop]);

    const cardOptions = React.useMemo(
        () => cards.map((card) => ({ value: String(card.id), label: `#${card.id} ${card.name}` })),
        [cards]
    );
    const selectedCardOption = cardOptions.find((option) => option.value === cardId) || null;
    const variantOptions = sourceList.map((source) => ({
        value: Number(source.variant),
        label: `${t('moderation.runestones.variant')} ${source.variant} (${source.width}×${source.height})`,
    }));
    const selectedVariantOption = variantOptions.find((option) => Number(option.value) === Number(variant)) || null;

    const cropPx = crop
        ? {
              x: Math.round(crop.x * sourceWidth),
              y: Math.round(crop.y * sourceHeight),
              width: Math.round(crop.width * sourceWidth),
              height: Math.round(crop.height * sourceHeight),
          }
        : { x: 0, y: 0, width: 0, height: 0 };

    function setCropPx(field, rawValue) {
        const value = Number(rawValue);
        if (!Number.isFinite(value)) return;
        setCrop((current) => {
            const base = current || status?.defaultCrop || DEFAULT_LOCAL_CROP;
            const widthPx = field === 'width' ? clamp(value, 8, sourceWidth) : base.width * sourceWidth;
            const heightPx = field === 'height' ? clamp(value, 8, sourceHeight) : base.height * sourceHeight;
            const xPx =
                field === 'x'
                    ? clamp(value, 0, sourceWidth - widthPx)
                    : clamp(base.x * sourceWidth, 0, sourceWidth - widthPx);
            const yPx =
                field === 'y'
                    ? clamp(value, 0, sourceHeight - heightPx)
                    : clamp(base.y * sourceHeight, 0, sourceHeight - heightPx);
            return normalizeCrop({
                x: xPx / sourceWidth,
                y: yPx / sourceHeight,
                width: widthPx / sourceWidth,
                height: heightPx / sourceHeight,
            });
        });
    }

    function changeVariant(nextVariant) {
        setVariant(nextVariant);
        const saved = status?.positions?.[cardId];
        if (saved && Number(saved.variant) === Number(nextVariant)) {
            setCrop({ x: saved.x, y: saved.y, width: saved.width, height: saved.height });
        } else {
            setCrop(status?.defaultCrop || DEFAULT_LOCAL_CROP);
        }
    }

    function onCropPointerDown(event) {
        if (!crop) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const rect = event.currentTarget.parentElement?.getBoundingClientRect();
        if (!rect) return;
        dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            crop: { ...crop },
            rect,
        };
    }

    function onCropPointerMove(event) {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const dx = (event.clientX - drag.startX) / drag.rect.width;
        const dy = (event.clientY - drag.startY) / drag.rect.height;
        setCrop(
            normalizeCrop({
                ...drag.crop,
                x: clamp(drag.crop.x + dx, 0, 1 - drag.crop.width),
                y: clamp(drag.crop.y + dy, 0, 1 - drag.crop.height),
            })
        );
    }

    function endDrag(event) {
        if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
    }

    async function importPack(mode, options) {
        setBusy(mode);
        setError('');
        setNotice('');
        try {
            const response = await fetch('/api/v2/moderation/runestones', options);
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            if (data?.status) {
                setStatus(data.status);
                setSourceNonce((value) => value + 1);
            }
            setSelectedFile(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
            setNotice(t('moderation.runestones.imported'));
        } catch (err) {
            setError(err.message || t('moderation.error'));
        } finally {
            setBusy('');
        }
    }

    function handleUpload() {
        if (!selectedFile) {
            setError(t('moderation.runestones.chooseFile'));
            return;
        }
        const form = new FormData();
        form.append('file', selectedFile);
        importPack('upload', { method: 'POST', body: form });
    }

    function fetchMonu() {
        importPack('monu', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source: 'monu' }),
        });
    }

    async function postPosition(payload) {
        setBusy(payload.reset ? 'reset' : 'save');
        setError('');
        setNotice('');
        try {
            const response = await fetch('/api/v2/moderation/runestones/position', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            setStatus((current) => {
                if (!current) return current;
                const positions = { ...(current.positions || {}) };
                if (data?.position) positions[payload.cardId] = data.position;
                else delete positions[payload.cardId];
                return { ...current, version: data?.version ?? current.version, positions };
            });
            if (data?.position) {
                setCrop({
                    x: data.position.x,
                    y: data.position.y,
                    width: data.position.width,
                    height: data.position.height,
                });
            }
            setNotice(t(payload.reset ? 'moderation.runestones.positionReset' : 'moderation.runestones.positionSaved'));
        } catch (err) {
            setError(err.message || t('moderation.error'));
        } finally {
            setBusy('');
        }
    }

    function savePosition() {
        if (!cardId || !crop) return;
        postPosition({ cardId, variant, ...crop });
    }

    function resetPosition() {
        if (!cardId) return;
        postPosition({ cardId, reset: true });
    }

    async function uploadAlt() {
        if (!cardId) return;
        if (!altFile) {
            setError(t('moderation.runestones.chooseAltFile'));
            return;
        }
        setAltBusy('upload');
        setError('');
        setNotice('');
        try {
            const form = new FormData();
            form.append('file', altFile);
            form.append('cardId', String(cardId));
            form.append('label', altLabel);
            form.append('fullCard', altFullCard ? '1' : '0');
            const response = await fetch('/api/v2/moderation/runestones/alts', {
                method: 'POST',
                body: form,
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            if (data?.status) setStatus(data.status);
            else await loadStatus();
            setAltFile(null);
            setAltLabel('');
            setAltFullCard(false);
            if (altFileInputRef.current) altFileInputRef.current.value = '';
            setNotice(t('moderation.runestones.altUploaded'));
        } catch (err) {
            setError(err.message || t('moderation.error'));
        } finally {
            setAltBusy('');
        }
    }

    async function deleteAlt(altId) {
        setAltBusy(`delete:${altId}`);
        setError('');
        setNotice('');
        try {
            const response = await fetch(`/api/v2/moderation/runestones/alts?id=${encodeURIComponent(altId)}`, {
                method: 'DELETE',
            });
            const data = await response.json().catch(() => null);
            if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
            if (data?.status) setStatus(data.status);
            else await loadStatus();
            setNotice(t('moderation.runestones.altDeleted'));
        } catch (err) {
            setError(err.message || t('moderation.error'));
        } finally {
            setAltBusy('');
        }
    }

    const importedAt = status?.meta?.importedAt ? new Date(status.meta.importedAt).toLocaleString() : '';
    const artVersion = encodeURIComponent(String(status?.version || ''));
    const cardAlts = (status?.alts || []).filter((alt) => Number(alt.cardId) === Number(cardId));

    return (
        <>
            <Muted>{t('moderation.runestones.description')}</Muted>
            {error ? <ErrorText>{error}</ErrorText> : null}
            {notice ? <p className={styles.runestoneNotice}>{notice}</p> : null}

            <div className={styles.actionPanel}>
                <div className={styles.field}>
                    <span>{t('moderation.runestones.currentPack')}</span>
                    {status?.meta ? (
                        <div className={styles.latestRuns}>
                            <p className={styles.rowMeta}>
                                {status.meta.description || t('moderation.runestones.unnamedPack')}
                            </p>
                            <p className={styles.rowMeta}>
                                {t('moderation.runestones.packDetails')
                                    .replace('{cards}', String(status.meta.cardCount ?? 0))
                                    .replace('{variants}', String(status.meta.variantCount ?? 0))
                                    .replace('{costs}', String(status.meta.costCount ?? 0))}
                            </p>
                            <p className={styles.rowMeta}>
                                {t('moderation.runestones.importedAt')}: {importedAt}
                                {status.meta.source ? ` · ${status.meta.source}` : ''}
                            </p>
                            {status.meta.packFormat ? (
                                <Badge variant="default" className={styles.rowBadge}>
                                    format {status.meta.packFormat}
                                </Badge>
                            ) : null}
                        </div>
                    ) : (
                        <p className={styles.rowMeta}>
                            {loading ? t('moderation.runestones.loading') : t('moderation.runestones.noPack')}
                        </p>
                    )}
                </div>
                <div className={styles.runestoneFileRow}>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".zip,application/zip"
                        className={styles.input}
                        onChange={(event) => setSelectedFile(event.target.files?.[0] || null)}
                        aria-label={t('moderation.runestones.fileLabel')}
                    />
                    <Button onClick={handleUpload} disabled={Boolean(busy) || !selectedFile}>
                        {busy === 'upload' ? t('moderation.runestones.importing') : t('moderation.runestones.import')}
                    </Button>
                    <Button onClick={fetchMonu} disabled={Boolean(busy)}>
                        {busy === 'monu' ? t('moderation.runestones.fetching') : t('moderation.runestones.fetchMonu')}
                    </Button>
                </div>
                <p className={styles.rowMeta}>{t('moderation.runestones.fetchHint')}</p>
            </div>

            <div className={styles.field}>
                <span>{t('moderation.runestones.card')}</span>
                <div className={styles.runestoneCardPicker}>
                    <Select
                        classNamePrefix="sts-select"
                        instanceId="mod-runestone-card"
                        options={cardOptions}
                        value={selectedCardOption}
                        onChange={(option) => {
                            setCardId(option ? String(option.value) : '');
                            setNotice('');
                            setError('');
                        }}
                        isSearchable
                        menuPosition="absolute"
                        menuPlacement="auto"
                        aria-label={t('moderation.runestones.card')}
                        theme={selectTheme}
                        styles={selectStyles}
                    />
                </div>
            </div>

            {cardId ? (
                <div className={styles.runestoneLayout}>
                    <div className={styles.runestonePane}>
                        <div className={styles.field}>
                            <span>{t('moderation.runestones.sourcePreview')}</span>
                            {selectedSource ? (
                                <div className={styles.runestoneSourcePreview}>
                                    <img
                                        key={`${cardId}-${variant}-${sourceNonce}`}
                                        src={`/api/v2/moderation/runestones/source?cardId=${encodeURIComponent(
                                            cardId
                                        )}&variant=${encodeURIComponent(variant)}`}
                                        alt=""
                                        className={styles.runestoneSourceImage}
                                        draggable={false}
                                    />
                                    {crop ? (
                                        <div
                                            className={styles.runestoneCropBox}
                                            style={{
                                                left: `${crop.x * 100}%`,
                                                top: `${crop.y * 100}%`,
                                                width: `${crop.width * 100}%`,
                                                height: `${crop.height * 100}%`,
                                            }}
                                            onPointerDown={onCropPointerDown}
                                            onPointerMove={onCropPointerMove}
                                            onPointerUp={endDrag}
                                            onPointerCancel={endDrag}
                                            onLostPointerCapture={endDrag}
                                        />
                                    ) : null}
                                </div>
                            ) : (
                                <p className={styles.rowMeta}>{t('moderation.runestones.sourceUnavailable')}</p>
                            )}
                        </div>

                        {sourceList.length > 1 ? (
                            <div className={styles.field}>
                                <span>{t('moderation.runestones.variant')}</span>
                                <div className={styles.runestoneCardPicker}>
                                    <Select
                                        classNamePrefix="sts-select"
                                        instanceId="mod-runestone-variant"
                                        options={variantOptions}
                                        value={selectedVariantOption}
                                        onChange={(option) => changeVariant(option ? Number(option.value) : 0)}
                                        isSearchable={false}
                                        menuPosition="absolute"
                                        menuPlacement="auto"
                                        aria-label={t('moderation.runestones.variant')}
                                        theme={selectTheme}
                                        styles={selectStyles}
                                    />
                                </div>
                            </div>
                        ) : null}

                        {crop && selectedSource ? (
                            <div className={styles.runestoneCropGrid}>
                                <label className={styles.field}>
                                    <span>X</span>
                                    <input
                                        type="number"
                                        className={styles.input}
                                        min={0}
                                        max={Math.max(0, sourceWidth - cropPx.width)}
                                        step={1}
                                        value={cropPx.x}
                                        onChange={(event) => setCropPx('x', event.target.value)}
                                    />
                                </label>
                                <label className={styles.field}>
                                    <span>Y</span>
                                    <input
                                        type="number"
                                        className={styles.input}
                                        min={0}
                                        max={Math.max(0, sourceHeight - cropPx.height)}
                                        step={1}
                                        value={cropPx.y}
                                        onChange={(event) => setCropPx('y', event.target.value)}
                                    />
                                </label>
                                <label className={styles.field}>
                                    <span>{t('moderation.runestones.width')}</span>
                                    <input
                                        type="number"
                                        className={styles.input}
                                        min={8}
                                        max={sourceWidth}
                                        step={1}
                                        value={cropPx.width}
                                        onChange={(event) => setCropPx('width', event.target.value)}
                                    />
                                </label>
                                <label className={styles.field}>
                                    <span>{t('moderation.runestones.height')}</span>
                                    <input
                                        type="number"
                                        className={styles.input}
                                        min={8}
                                        max={sourceHeight}
                                        step={1}
                                        value={cropPx.height}
                                        onChange={(event) => setCropPx('height', event.target.value)}
                                    />
                                </label>
                            </div>
                        ) : null}
                    </div>

                    <div className={styles.runestonePane}>
                        <div className={styles.field}>
                            <span>{t('moderation.runestones.cardPreview')}</span>
                            <img
                                className={styles.runestoneArtPreview}
                                src={`/runestone-cards/art/${encodeURIComponent(cardId)}.webp?v=${artVersion}`}
                                alt=""
                            />
                        </div>
                        <div className={styles.formActions}>
                            <Button onClick={savePosition} disabled={Boolean(busy) || !crop || !selectedSource}>
                                {busy === 'save'
                                    ? t('moderation.runestones.saving')
                                    : t('moderation.runestones.savePosition')}
                            </Button>
                            <Button onClick={resetPosition} disabled={Boolean(busy) || !selectedSource}>
                                {busy === 'reset'
                                    ? t('moderation.runestones.resetting')
                                    : t('moderation.runestones.resetPosition')}
                            </Button>
                        </div>
                    </div>
                </div>
            ) : null}

            {cardId ? (
                <div className={styles.actionPanel}>
                    <div className={styles.field}>
                        <span>{t('moderation.runestones.altsTitle')}</span>
                        <p className={styles.rowMeta}>{t('moderation.runestones.altsHint')}</p>
                        {cardAlts.length === 0 ? (
                            <p className={styles.rowMeta}>{t('moderation.runestones.altsEmpty')}</p>
                        ) : (
                            <div className={styles.runestoneAltsGrid}>
                                {cardAlts.map((alt) => (
                                    <div key={alt.id} className={styles.runestoneAltCard}>
                                        <div className={styles.runestoneAltPreview}>
                                            <img src={`${alt.url}?v=${artVersion}`} alt="" />
                                            {alt.fullCard ? (
                                                <Badge variant="default" className={styles.runestoneAltBadge}>
                                                    {t('moderation.runestones.altFullCard')}
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <div className={styles.runestoneAltMeta}>
                                            <span className={styles.runestoneAltLabel}>
                                                {alt.label || `#${alt.id.slice(0, 8)}`}
                                            </span>
                                            <Button
                                                size="sm"
                                                variant="danger"
                                                disabled={Boolean(altBusy)}
                                                onClick={() => deleteAlt(alt.id)}
                                            >
                                                {altBusy === `delete:${alt.id}`
                                                    ? t('moderation.runestones.altDeleting')
                                                    : t('moderation.runestones.altDelete')}
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className={styles.field}>
                        <span>{t('moderation.runestones.altUploadTitle')}</span>
                        <div className={styles.runestoneAltForm}>
                            <input
                                ref={altFileInputRef}
                                type="file"
                                accept="image/*"
                                className={styles.input}
                                onChange={(event) => setAltFile(event.target.files?.[0] || null)}
                                aria-label={t('moderation.runestones.altFileLabel')}
                            />
                            <input
                                type="text"
                                className={styles.input}
                                value={altLabel}
                                maxLength={60}
                                onChange={(event) => setAltLabel(event.target.value)}
                                placeholder={t('moderation.runestones.altLabelPlaceholder')}
                                aria-label={t('moderation.runestones.altLabel')}
                            />
                            <label className={styles.toggle}>
                                <input
                                    type="checkbox"
                                    checked={altFullCard}
                                    onChange={(event) => setAltFullCard(event.target.checked)}
                                />
                                {t('moderation.runestones.altFullCard')}
                            </label>
                            <Button onClick={uploadAlt} disabled={Boolean(altBusy) || !altFile}>
                                {altBusy === 'upload'
                                    ? t('moderation.runestones.altUploading')
                                    : t('moderation.runestones.altUpload')}
                            </Button>
                        </div>
                        <p className={styles.rowMeta}>{t('moderation.runestones.altFullCardHint')}</p>
                    </div>
                </div>
            ) : null}
        </>
    );
}
