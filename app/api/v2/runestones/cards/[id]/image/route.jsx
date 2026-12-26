import { NextResponse } from 'next/server';
import { ImageResponse } from 'next/og';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { fetchRunestoneCards } from '../../../../../../_src/utils/runestones';
import { KEYWORD_COLORS, KEYWORD_NAMES, MANA_INFO, costTokensList } from '../../../../../../_src/utils/runestoneDeck';
import { getSourceAtlas } from '../../../../../../../lib/runestone-assets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WIDTH = 960;
const HEIGHT = 1440;
const PUBLIC_ROOT = path.join(process.cwd(), 'public');
const COST_BASE = '/runestone-cards/cost';
const ART_BASE = '/runestone-cards/art';
const INGAME_BASE = '/runestone-cards/ingame';

const TYPE_COLORS = {
    Mob: '#e6dcc3',
    Artifact: '#8cc2b4',
    Spell: '#d09edb',
};

const TIER_COLORS = {
    Elite: '#b88e4f',
    Boss: '#bd1c1c',
    Token: '#a6a6a6',
};

const NAME_COLOR_OVERRIDES = {
    222: '#318c66',
};

const GLASS_BORDER = 'rgba(255,255,255,0.12)';
const TEXT_2 = '#bababa';

const imageDataCache = new Map();
const renderedCache = new Map();
const IMAGE_CACHE_LIMIT = 600;
const RENDER_CACHE_LIMIT = 100;

function safePublicPath(relativeUrl) {
    if (!relativeUrl || typeof relativeUrl !== 'string' || !relativeUrl.startsWith('/')) return null;
    const normalized = path.posix.normalize(relativeUrl.split(/[?#]/)[0]);
    if (!normalized.startsWith('/runestone-cards/')) return null;
    const full = path.join(PUBLIC_ROOT, normalized.slice(1));
    const root = PUBLIC_ROOT.endsWith(path.sep) ? PUBLIC_ROOT : PUBLIC_ROOT + path.sep;
    if (!full.startsWith(root)) return null;
    return full;
}

async function publicImageDataUrl(relativeUrl, width = null, height = null, fit = 'cover') {
    const key = `${relativeUrl}:${width || 'raw'}x${height || 'raw'}:${fit}`;
    if (imageDataCache.has(key)) return imageDataCache.get(key);
    const file = safePublicPath(relativeUrl);
    if (!file) return null;
    try {
        const bytes = await fs.readFile(file);
        let input = sharp(bytes);
        if (width && height) {
            input = input.resize(width, height, { fit, position: 'centre' });
        }
        const png = await input.png().toBuffer();
        const value = 'data:image/png;base64,' + png.toString('base64');
        imageDataCache.set(key, value);
        if (imageDataCache.size > IMAGE_CACHE_LIMIT) imageDataCache.delete(imageDataCache.keys().next().value);
        return value;
    } catch (e) {
        return null;
    }
}

function tokenFile(symbol) {
    if (/\d/.test(symbol)) return `cost_${symbol}`;
    return MANA_INFO[symbol]?.file || null;
}

function normalizeDescription(text) {
    return String(text || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const KEYWORD_REGEX = new RegExp(
    `\\b(${KEYWORD_NAMES.slice()
        .sort((a, b) => b.length - a.length)
        .map(escapeRegExp)
        .join('|')})\\b`,
    'gi'
);
const KEYWORD_LOOKUP = new Map(Object.entries(KEYWORD_COLORS).map(([k, v]) => [k.toLowerCase(), v]));

function nameColorFor(card) {
    return NAME_COLOR_OVERRIDES[card.id] || TIER_COLORS[card.tier] || TYPE_COLORS[card.type] || '#ffffff';
}

function headerBackground(card) {
    if (card.type === 'Artifact') return '#ae4c3e';
    if (card.tier === 'Normal' && card.type === 'Spell') return '#508ca8';
    return 'rgba(34,34,34,0.85)';
}

function textSizeFor(description, fullCard) {
    const length = description.length;
    if (fullCard) return length > 300 ? 36 : length > 200 ? 39 : 45;
    return length > 300 ? 33 : length > 200 ? 36 : 42;
}

async function buildRenderData(card, selectedAlt) {
    let fullCard = Boolean(selectedAlt?.fullCard);
    const description = normalizeDescription(card.description);
    const costTokens = costTokensList(card.cost);
    const inlineFiles = new Set();
    for (const match of description.matchAll(/\{([^}]+)\}/g)) {
        const file = tokenFile(match[1]);
        if (file) inlineFiles.add(file);
    }
    const allFiles = new Set([...costTokens.map((t) => t.file), ...inlineFiles]);
    const costImages = {};
    await Promise.all(
        [...allFiles].map(async (file) => {
            const src = await publicImageDataUrl(`${COST_BASE}/${file}.png`, 90, 90, 'contain');
            if (src) costImages[file] = src;
        })
    );
    const artRelative = selectedAlt ? selectedAlt.url : `${ART_BASE}/${card.id}.webp`;
    let artImage = fullCard
        ? await publicImageDataUrl(artRelative, WIDTH, HEIGHT, 'cover')
        : await publicImageDataUrl(artRelative, WIDTH, 720, 'cover');
    // Stale alt rows can point at missing files (e.g. local data without the
    // uploaded artwork). Fall back to the default card art in normal layout
    // rather than rendering a blank gradient.
    if (!artImage && selectedAlt) {
        fullCard = false;
        artImage = await publicImageDataUrl(`${ART_BASE}/${card.id}.webp`, WIDTH, 720, 'cover');
    }
    return { fullCard, description, costTokens, costImages, artImage, html: null };
}

function appendTextNodes(nodes, text, baseStyle, keyPrefix, offset) {
    if (!text) return;
    // Keep each word (plus trailing whitespace) as its own flex item so text
    // can wrap naturally inside satori's flex-wrap description rows instead of
    // the whole run being treated as one unbreakable flex item.
    const re = /\S+\s*/g;
    let consumed = 0;
    let match;
    let index = offset;
    while ((match = re.exec(text)) !== null) {
        if (match.index > consumed) {
            nodes.push(
                <span key={`${keyPrefix}-t-${index}`} style={{ whiteSpace: 'pre-wrap', ...baseStyle }}>
                    {text.slice(consumed, match.index)}
                </span>
            );
            index += 1;
        }
        nodes.push(
            <span key={`${keyPrefix}-t-${index}`} style={{ whiteSpace: 'pre-wrap', ...baseStyle }}>
                {match[0]}
            </span>
        );
        index += 1;
        consumed = re.lastIndex;
    }
    if (consumed < text.length) {
        nodes.push(
            <span key={`${keyPrefix}-t-${index}`} style={{ whiteSpace: 'pre-wrap', ...baseStyle }}>
                {text.slice(consumed)}
            </span>
        );
    }
}

function renderInlineText(text, costImages, baseStyle, keyPrefix) {
    if (!text) return [];
    const nodes = [];
    let cursor = 0;
    const combined = new RegExp(`(\\{[^}]+\\})|(${KEYWORD_REGEX.source})`, 'gi');
    let match;
    while ((match = combined.exec(text)) !== null) {
        if (match.index > cursor) {
            appendTextNodes(nodes, text.slice(cursor, match.index), baseStyle, keyPrefix, cursor);
        }
        const piece = match[0];
        const tokenMatch = piece.match(/^\{([^}]+)\}$/);
        if (tokenMatch) {
            const file = tokenFile(tokenMatch[1]);
            const src = file ? costImages[file] : null;
            if (src) {
                nodes.push(
                    <img
                        key={`${keyPrefix}-i-${match.index}`}
                        src={src}
                        style={{ width: 54, height: 54, margin: '0 3px', objectFit: 'contain' }}
                    />
                );
            } else {
                nodes.push(
                    <span key={`${keyPrefix}-m-${match.index}`} style={{ whiteSpace: 'pre-wrap', ...baseStyle }}>
                        {piece}
                    </span>
                );
            }
        } else {
            const color = KEYWORD_LOOKUP.get(piece.toLowerCase());
            nodes.push(
                <span
                    key={`${keyPrefix}-k-${match.index}`}
                    style={{
                        whiteSpace: 'pre-wrap',
                        ...baseStyle,
                        ...(color ? { color } : {}),
                    }}
                >
                    {piece}
                </span>
            );
        }
        cursor = match.index + piece.length;
    }
    if (cursor < text.length) {
        appendTextNodes(nodes, text.slice(cursor), baseStyle, keyPrefix, cursor);
    }
    return nodes;
}

function Description({ description, costImages, fullCard }) {
    const lines = description.split('\n');
    const fontSize = textSizeFor(description, fullCard);
    const baseStyle = {
        fontSize,
        lineHeight: fullCard ? 1.35 : 1.35,
        color: fullCard ? '#ffffff' : TEXT_2,
        fontWeight: fullCard ? 500 : 400,
        ...(fullCard
            ? { textShadow: '0 2px 4px rgba(0,0,0,1), 0 0 10px rgba(0,0,0,0.95)' }
            : {}),
    };
    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                ...(fullCard
                    ? {
                          flex: '0 1 auto',
                          maxHeight: '45%',
                          margin: 0,
                          padding: '36px 48px 30px',
                      }
                    : { flex: 1, marginBottom: 24, overflow: 'hidden' }),
            }}
        >
            {lines.map((line, index) => (
                <div
                    key={index}
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        ...(/^\s*$/.test(line) ? { minHeight: fontSize } : {}),
                    }}
                >
                    {renderInlineText(line, costImages, baseStyle, `l${index}`)}
                </div>
            ))}
        </div>
    );
}

export function buildRunestoneCardImage(card, data) {
    const { fullCard, description, costTokens, costImages, artImage } = data;
    const accent = card.accent || '#b7a47e';
    const nameColor = nameColorFor(card);
    const typeColor = TYPE_COLORS[card.type] || '#ffffff';
    const headerBg = headerBackground(card);
    const nameLength = String(card.name || '').length;
    const nameSize = nameLength > 30 ? 42 : nameLength > 24 ? 48 : nameLength > 18 ? 54 : 60;
    const boldItalic = { fontWeight: 700 };
    const footerBg = fullCard ? (headerBg.startsWith('#') ? headerBg : 'rgba(34,34,34,0.85)') : 'transparent';
    const tokenSrc = (file) => costImages[file] || null;

    const content = (
        <div
            style={{
                position: 'relative',
                width: WIDTH,
                height: HEIGHT,
                display: 'flex',
                flexDirection: 'column',
                background: 'rgba(17,17,17,0.9)',
                overflow: 'hidden',
                color: '#ffffff',
                fontFamily: 'sans-serif',
            }}
        >
            {fullCard && artImage ? (
                <img
                    src={artImage}
                    style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: WIDTH,
                        height: HEIGHT,
                        objectFit: 'cover',
                    }}
                />
            ) : null}

            <div
                style={{
                    position: 'relative',
                    height: 162,
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 36px',
                    background: fullCard
                        ? headerBg.startsWith('#')
                            ? headerBg
                            : 'rgba(34,34,34,0.78)'
                        : headerBg,
                    borderBottom: `3px solid ${GLASS_BORDER}`,
                }}
            >
                <div
                    style={{
                        width: '100%',
                        paddingBottom: 24,
                        textAlign: 'center',
                        fontSize: nameSize,
                        fontWeight: 700,
                        lineHeight: 1.2,
                        color: nameColor,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        textShadow: '0 3px 3px rgba(0,0,0,0.8), 0 0 12px rgba(0,0,0,0.45)',
                        display: 'flex',
                        justifyContent: 'center',
                    }}
                >
                    {card.name}
                </div>
            </div>

            {!fullCard ? (
                artImage ? (
                    <img
                        src={artImage}
                        style={{
                            width: WIDTH,
                            height: 720,
                            flexShrink: 0,
                            objectFit: 'cover',
                            borderBottom: `3px solid ${GLASS_BORDER}`,
                            background: '#222222',
                        }}
                    />
                ) : (
                    <div
                        style={{
                            width: WIDTH,
                            height: 720,
                            flexShrink: 0,
                            borderBottom: `3px solid ${GLASS_BORDER}`,
                            background: '#222222',
                        }}
                    />
                )
            ) : null}

            {/* Satori ignores z-index; paint the cost badges after the art so
                they stay above the image's top edge (DOM order = stacking). */}
            <div
                style={{
                    position: 'absolute',
                    top: 117,
                    left: 0,
                    right: 0,
                    height: 90,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                }}
            >
                {costTokens.map((token, index) => {
                    const src = tokenSrc(token.file);
                    return src ? (
                        <img
                            key={`${token.file}-${index}`}
                            src={src}
                            style={{ width: 90, height: 90, objectFit: 'contain' }}
                        />
                    ) : null;
                })}
            </div>

            <div
                style={{
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    flex: 1,
                    minHeight: 0,
                    ...(fullCard
                        ? {
                              justifyContent: 'flex-end',
                              padding: 0,
                              background:
                                  'linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.08) 28%, rgba(0,0,0,0.48) 48%, rgba(0,0,0,0.78) 76%, rgba(0,0,0,0.9) 100%)',
                          }
                        : { padding: '24px 42px 30px' }),
                }}
            >
                {description ? (
                    <Description description={description} costImages={costImages} fullCard={fullCard} />
                ) : (
                    <div style={{ display: 'flex', flex: 1 }} />
                )}

                <div
                    style={{
                        display: 'flex',
                        alignItems: 'flex-end',
                        gap: 24,
                        marginTop: fullCard ? 0 : 'auto',
                        paddingTop: fullCard ? 0 : 33,
                        ...(fullCard
                            ? { padding: '24px 36px', background: footerBg }
                            : {}),
                        borderTop: `3px solid ${GLASS_BORDER}`,
                    }}
                >
                    <div
                        style={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            minWidth: 0,
                        }}
                    >
                        {card.power !== null && card.power !== undefined ? (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                                <div
                                    style={{
                                        fontSize: 30,
                                        fontWeight: 600,
                                        letterSpacing: '0.1em',
                                        textTransform: 'uppercase',
                                        color: TEXT_2,
                                        lineHeight: 1.1,
                                    }}
                                >
                                    POWER
                                </div>
                                <div style={{ display: 'flex', fontSize: 60, fontWeight: 700, lineHeight: 1, color: '#f7cc3d' }}>
                                    {card.power}
                                </div>
                            </div>
                        ) : null}
                    </div>

                    <div
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 6,
                            minWidth: 0,
                            textAlign: 'center',
                        }}
                    >
                        <div
                            style={{
                                fontSize: 36,
                                letterSpacing: '0.08em',
                                textTransform: 'uppercase',
                                color: typeColor,
                                lineHeight: 1.15,
                                fontWeight: 600,
                            }}
                        >
                            {card.tierRaw || `${card.tier} ${card.type}`}
                        </div>
                        {card.species?.length ? (
                            <div
                                style={{
                                    fontSize: 39,
                                    color: TEXT_2,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    maxWidth: 690,
                                }}
                            >
                                {card.species.join(' · ')}
                            </div>
                        ) : null}
                    </div>

                    <div
                        style={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-end',
                            minWidth: 0,
                        }}
                    >
                        {card.health !== null && card.health !== undefined ? (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                <div
                                    style={{
                                        fontSize: 30,
                                        fontWeight: 600,
                                        letterSpacing: '0.1em',
                                        textTransform: 'uppercase',
                                        color: TEXT_2,
                                        lineHeight: 1.1,
                                    }}
                                >
                                    HEALTH
                                </div>
                                <div style={{ display: 'flex', fontSize: 60, fontWeight: 700, lineHeight: 1, color: '#e22727' }}>
                                    {card.health}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </div>
            </div>

            <div
                style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: WIDTH,
                    height: HEIGHT,
                    border: `12px solid ${accent}`,
                    boxSizing: 'border-box',
                }}
            />
        </div>
    );
    return content;
}

export async function GET(request, { params }) {
    const p = await params;
    const cardId = Number(p?.id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
        return NextResponse.json({ error: 'invalid card id' }, { status: 400 });
    }
    const { cards, error } = await fetchRunestoneCards();
    if (error || !Array.isArray(cards)) {
        return NextResponse.json({ error: 'Could not load Runestone cards.' }, { status: 502 });
    }
    const card = cards.find((c) => Number(c.id) === cardId);
    if (!card) {
        return NextResponse.json({ error: 'card not found' }, { status: 404 });
    }
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get('mode');
    const ingame = mode === 'ingame' || searchParams.get('ingame') === '1' || searchParams.get('ingame') === 'true';
    if (ingame) {
        const ingameKey = `ingame:${cardId}`;
        const cachedIngame = renderedCache.get(ingameKey);
        if (cachedIngame) {
            renderedCache.delete(ingameKey);
            renderedCache.set(ingameKey, cachedIngame);
            return new Response(cachedIngame, {
                headers: {
                    'Content-Type': 'image/png',
                    'Content-Length': String(cachedIngame.byteLength),
                    'Cache-Control': 'public, max-age=300',
                },
            });
        }
        let sourceBuffer = null;
        let sourceWidth = 0;
        let sourceHeight = 0;
        // The imported resource pack data directory is gitignored, so deployed
        // instances may not have the original atlas files. Prefer the tracked
        // public textures (generated from that pack) and only fall back to the
        // admin-imported atlas when the public copy is unavailable.
        try {
            const publicFile = safePublicPath(`${INGAME_BASE}/${cardId}.webp`);
            if (publicFile) {
                const bytes = await fs.readFile(publicFile);
                const meta = await sharp(bytes).metadata();
                if (meta.width && meta.height) {
                    sourceBuffer = bytes;
                    sourceWidth = meta.width;
                    sourceHeight = meta.height;
                }
            }
        } catch (err) {
            sourceBuffer = null;
        }
        if (!sourceBuffer) {
            try {
                const source = await getSourceAtlas(cardId);
                sourceBuffer = source.buffer;
                sourceWidth = source.width;
                sourceHeight = source.height;
            } catch (err) {
                return NextResponse.json({ error: 'in-game card image not found' }, { status: 404 });
            }
        }
        // Keep the resource pack's native card resolution. Upscaling pixel art
        // makes Discord resample the enlarged blocks and soften the card.
        const buffer = await sharp(sourceBuffer).png().toBuffer();
        renderedCache.set(ingameKey, buffer);
        if (renderedCache.size > RENDER_CACHE_LIMIT) renderedCache.delete(renderedCache.keys().next().value);
        return new Response(buffer, {
            headers: {
                'Content-Type': 'image/png',
                'Content-Length': String(buffer.byteLength),
                'Cache-Control': 'public, max-age=300',
            },
        });
    }
    const artParam = searchParams.get('art');
    let selectedAlt = null;
    if (artParam && artParam !== 'default') {
        selectedAlt = (card.alts || []).find((alt) => String(alt.id) === artParam) || null;
        if (!selectedAlt) {
            return NextResponse.json({ error: 'alt art not found' }, { status: 404 });
        }
    }
    const cacheKey = `${card.id}:${selectedAlt ? selectedAlt.id : 'default'}`;
    const cached = renderedCache.get(cacheKey);
    if (cached) {
        renderedCache.delete(cacheKey);
        renderedCache.set(cacheKey, cached);
        return new Response(cached, {
            headers: {
                'Content-Type': 'image/png',
                'Content-Length': String(cached.byteLength),
                'Cache-Control': 'public, max-age=300',
            },
        });
    }
    const data = await buildRenderData(card, selectedAlt);
    const image = new ImageResponse(buildRunestoneCardImage(card, data), { width: WIDTH, height: HEIGHT });
    const buffer = Buffer.from(await image.arrayBuffer());
    renderedCache.set(cacheKey, buffer);
    if (renderedCache.size > RENDER_CACHE_LIMIT) renderedCache.delete(renderedCache.keys().next().value);
    return new Response(buffer, {
        headers: {
            'Content-Type': 'image/png',
            'Content-Length': String(buffer.byteLength),
            'Cache-Control': 'public, max-age=300',
        },
    });
}
