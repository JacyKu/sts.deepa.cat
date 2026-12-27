import { ImageResponse } from 'next/og';
import { limitRequest } from '../../../../lib/rate-limit';
import fs from 'fs/promises';
import path from 'path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { getItemData, getSkillsData, getItemDataVersion, getSkillsVersion } from '../../../_src/utils/itemsData';
import { getLinkPreviewData, getEffectiveBuildName, getSetPreviewData } from '../../../_src/utils/buildPreview';
import { getMinecraftTextureKey } from '../../../_src/utils/items/minecraftFallback';
import { displayTier } from '../../../_src/utils/items/tierDisplay';
import { getBuild, getBuildRevision, getPublicSkillSet } from '../../../../lib/sts-builds';
import { getDeck, getDeckRevision } from '../../../../lib/sts-decks';
import { EMBED_CARD_TEXT } from '../../../../lib/embed-text';
import { fetchRunestoneCards } from '../../../_src/utils/runestones';
import { parseCost, MANA_COLORS, MANA_INFO, costTokensList } from '../../../_src/utils/runestoneDeck';
import { getSpritesheetVersion } from '../../../../lib/spritesheet-version';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SLOT_LABELS = {
    mainhand: 'Mainhand',
    offhand: 'Offhand',
    helmet: 'Helmet',
    chestplate: 'Chestplate',
    leggings: 'Leggings',
    boots: 'Boots',
};

const MAX_MASTERWORK = { Rare: 4, Artifact: 4, Epic: 6 };

const ACCENT = '#9C59D1';
const TEXT = '#ffffff';
const MUTED = '#bababa';
const DIM = '#8a8a96';
const STAR = '#FFD24A';
const SKILL_BASE = '#C084FC';
const SKILL_SPEC = '#7CC4FF';
const SKILL_ENH = '#7EE787';
const EMBED_BG = 'linear-gradient(135deg, #151515 0%, #0c0c0c 45%, #000 100%)';
const PANEL = 'rgba(17, 17, 17, 0.9)';
const BORDER = 'rgba(255,255,255,0.12)';
const CZ_COLOR = '#703663'; // CZ/Depths abilities are always Twisted.

const STAR_PATH =
    'M316.9 18C311.6 7 300.4 0 288.1 0s-23.4 7-28.8 18L195 150.3 51.4 171.5c-12 1.8-22 10.2-25.7 21.7s-.7 24.2 7.9 32.7L137.8 329 113.2 474.7c-2 12 3 24.2 12.9 31.3s23 8 33.8 2.3l128.3-68.5 128.3 68.5c10.8 5.7 23.9 4.9 33.8-2.3s14.9-19.3 12.9-31.3L438.5 329 542.7 225.9c8.6-8.5 11.7-21.2 7.9-32.7s-13.7-19.9-25.7-21.7L381.2 150.3 316.9 18z';

let spriteInfoCache = null;
let spriteInfoVersion = null;
let faviconCache = null;
let seahorseCache;
// Discord CDN avatars fetched for the embed author bar, keyed by URL so
// repeated fetches (Discord re-fetches og images with each preview) stay cheap.
// Bounded like the card cache: distinct avatars would otherwise grow it
// forever across the process lifetime.
const AVATAR_CACHE_LIMIT = 300;
const avatarCache = new Map();

// Rendered cards, keyed by build id + revision (or the token / set version)
// plus the item-data version. Discord re-fetches the image for every preview
// of a message, and the save routes pre-render a build's card right after it
// is saved, so the common request is served from memory instead of paying for
// a fresh satori/sharp render. A plain Map doubles as an LRU: re-inserting a
// hit moves it to the end, and the oldest entry is evicted past the limit.
const CARD_CACHE_LIMIT = 150;
const cardCache = new Map();

// Finished 64x64 sprite crops (PNG data URLs), keyed by sheet + position. Cards
// share items heavily, so a repeated item skips sharp entirely; the limit only
// has to cover the working set of a few hundred distinct items. Data URLs are
// a couple of KB each, so this stays small.
const SPRITE_CACHE_LIMIT = 600;
const spriteDataCache = new Map();

async function respondCached(key, immutable, render) {
    const headers = {
        'Content-Type': 'image/png',
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    };
    const cached = cardCache.get(key);
    if (cached) {
        cardCache.delete(key);
        cardCache.set(key, cached);
        headers['Content-Length'] = String(cached.byteLength);
        return new Response(cached, { headers });
    }
    const response = await render();
    const body = await response.arrayBuffer();
    cardCache.set(key, body);
    if (cardCache.size > CARD_CACHE_LIMIT) cardCache.delete(cardCache.keys().next().value);
    headers['Content-Length'] = String(body.byteLength);
    return new Response(body, { headers });
}

async function getFaviconDataUrl() {
    if (faviconCache) return faviconCache;
    try {
        const buf = await sharp(path.join(process.cwd(), 'public', 'favicon', 'favicon.ico'))
            .resize(128, 128)
            .png()
            .toBuffer();
        faviconCache = `data:image/png;base64,${buf.toString('base64')}`;
    } catch (e) {
        faviconCache = null;
    }
    return faviconCache;
}

async function getSeahorseDataUrl() {
    if (seahorseCache !== undefined) return seahorseCache;
    try {
        const buf = await sharp(path.join(process.cwd(), 'public', 'images', 'emojis', 'seahorse.png'))
            .resize(128, 128, { fit: 'contain' })
            .png()
            .toBuffer();
        seahorseCache = `data:image/png;base64,${buf.toString('base64')}`;
    } catch (e) {
        seahorseCache = null;
    }
    return seahorseCache;
}

// Fetch a Discord CDN avatar and re-encode it as a PNG data URL for embedding
// in the card image. Returns null when the fetch fails (e.g. deleted avatar).
// The stored author avatar is either a Discord hash, an absolute URL
// (Minecraft head) or a site-relative URL (uploaded picture). Build the URL
// the embed can fetch: relative paths get the configured public origin.
//
// The fetch target must never come from the request Host (SSRF: a forged Host
// would make the server fetch an attacker-chosen host), so absolute URLs are
// host-allowlisted and relative ones are pinned to STS_PUBLIC_BASE_URL.
const ALLOWED_AVATAR_HOSTS = new Set(['cdn.discordapp.com', 'mc-heads.net']);

function resolveAuthorAvatarUrl(userId, avatar, origin) {
    if (!avatar) return null;
    if (avatar.startsWith('http')) {
        try {
            const url = new URL(avatar);
            if (url.protocol !== 'https:' || !ALLOWED_AVATAR_HOSTS.has(url.hostname)) return null;
            return url.toString();
        } catch (e) {
            return null;
        }
    }
    if (avatar.startsWith('/') && !avatar.startsWith('//')) return origin ? origin + avatar : null;
    return userId ? `https://cdn.discordapp.com/avatars/${userId}/${avatar}.png?size=256&format=png` : null;
}

async function getAvatarDataUrl(url) {
    if (avatarCache.has(url)) {
        const hit = avatarCache.get(url);
        avatarCache.delete(url);
        avatarCache.set(url, hit); // LRU: refresh recency
        return hit;
    }
    let dataUrl = null;
    try {
        // Redirects are not followed: an allowlisted host could otherwise
        // bounce the fetch to an arbitrary internal address.
        const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
        const type = res.headers.get('content-type') || '';
        if (res.ok && type.startsWith('image/')) {
            const buf = await sharp(await res.arrayBuffer())
                .resize(64, 64)
                .png()
                .toBuffer();
            dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
        }
    } catch (e) {
        dataUrl = null;
    }
    avatarCache.set(url, dataUrl);
    if (avatarCache.size > AVATAR_CACHE_LIMIT) avatarCache.delete(avatarCache.keys().next().value);
    return dataUrl;
}

function parseSpritePositions(raw) {
    const positions = {};
    const parsed = JSON.parse(raw);
    for (const [key, value] of Object.entries(parsed || {})) {
        const [x, y] = Array.isArray(value) ? value : [value && value.x, value && value.y];
        const px = Number(x);
        const py = Number(y);
        if (Number.isFinite(px) && Number.isFinite(py)) {
            positions[key] = { x: Math.abs(px), y: Math.abs(py) };
        }
    }
    return positions;
}

// Parses the spritesheet maps + position data once; crops 64x64 item textures on demand.
async function getSpriteInfo(version = getSpritesheetVersion()) {
    if (spriteInfoCache && spriteInfoVersion === version) return spriteInfoCache;
    if (spriteInfoVersion !== version) {
        spriteInfoCache = null;
        spriteDataCache.clear();
    }

    const base = path.join(process.cwd(), 'public', 'spritesheets');
    const [mapRaw, cssRaw, positionsRaw, sheet, mcPositionsRaw, mcSheet] = await Promise.all([
        fs.readFile(path.join(base, 'itemsheet-map.json'), 'utf8'),
        fs.readFile(path.join(base, '_itemsheet.css'), 'utf8'),
        fs.readFile(path.join(base, 'itemsheet-positions.json'), 'utf8'),
        fs.readFile(path.join(base, 'itemsheet.webp')),
        fs.readFile(path.join(base, 'minecraft-positions.json'), 'utf8'),
        fs.readFile(path.join(base, 'minecraft.webp')),
    ]);

    const map = JSON.parse(mapRaw);
    const positions = parseSpritePositions(positionsRaw);

    // Tokens whose sprite lives on the animated sheet (strips of frames).
    // Static item positions are not listed in the stylesheet, only in the
    // position JSON above.
    const animTokens = new Set();
    const animRe =
        /\.monumenta-([\w-]+)\s*\{\s*background-position:[^}]*background-image:\s*url\("\.\/itemsheet-anim\.(?:png|webp)"\)/g;
    let match;
    while ((match = animRe.exec(cssRaw))) {
        animTokens.add(match[1]);
    }

    const mcPositions = parseSpritePositions(mcPositionsRaw);

    spriteInfoCache = { map, positions, animTokens, sheet, mcPositions, mcSheet };
    spriteInfoVersion = version;
    return spriteInfoCache;
}

function findSpriteKey(map, itemKey, itemName) {
    const candidates = [
        itemName,
        itemName && itemName.replace(/^EX\s+/, ''),
        itemKey,
        itemKey && itemKey.replace(/^EX\s+/, ''),
        itemKey && itemKey.replace(/-[0-9]+$/, ''),
    ];
    for (const c of candidates) {
        if (c && map[c]) return map[c];
    }
    return null;
}

// The spritesheets are large (the item sheet is 16366x1648), and sharp decodes
// the whole sheet for every crop. Decoding is the expensive half of a render,
// so the raw pixels are memoised per request in `decodedSheets`: the six
// equipment slots all ask for the same sheet, and the first one to get there
// decodes it while the others await that same promise. That also cuts the peak
// memory of a card by the same factor, since the slots no longer decode the
// sheet concurrently. The map is created per render, so no multi-hundred-MB
// buffer outlives the request.
function decodeSheet(sheet, sheetId, decodedSheets) {
    let pending = decodedSheets.get(sheetId);
    if (!pending) {
        pending = sharp(sheet, { limitInputPixels: false }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        // Clear a failed decode so a later slot (or render) can retry.
        pending.catch(() => decodedSheets.delete(sheetId));
        decodedSheets.set(sheetId, pending);
    }
    return pending;
}

async function cropSprite(sheetId, sheet, pos, decodedSheets) {
    const key = `${sheetId}:${pos.x}:${pos.y}`;
    const cached = spriteDataCache.get(key);
    if (cached !== undefined) {
        spriteDataCache.delete(key);
        spriteDataCache.set(key, cached); // LRU: refresh recency
        return cached;
    }
    let dataUrl = null;
    try {
        const { data, info } = await decodeSheet(sheet, sheetId, decodedSheets);
        const buf = await sharp(data, {
            raw: { width: info.width, height: info.height, channels: info.channels },
            limitInputPixels: false,
        })
            .extract({ left: pos.x, top: pos.y, width: 64, height: 64 })
            .png()
            .toBuffer();
        dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
    } catch (e) {
        dataUrl = null;
    }
    spriteDataCache.set(key, dataUrl);
    if (spriteDataCache.size > SPRITE_CACHE_LIMIT) spriteDataCache.delete(spriteDataCache.keys().next().value);
    return dataUrl;
}

// Animated items come from the prerendered GIFs only (the same files the
// texture endpoint and the bot serve): their first frame is the strip start,
// identical to the animated sheet's cell. `animated: true` would load the
// whole frame stack as one tall canvas, so it is left off to extract a single
// 64x64 page. The frame is cached like any other crop.
async function animatedSpriteDataUrl(spriteKey) {
    const key = `gif:${spriteKey}`;
    const cached = spriteDataCache.get(key);
    if (cached !== undefined) {
        spriteDataCache.delete(key);
        spriteDataCache.set(key, cached);
        return cached;
    }
    let dataUrl = null;
    try {
        const pre = path.join(process.cwd(), 'public', 'spritesheets', 'textures', `${spriteKey}.gif`);
        const gif = await fs.readFile(pre);
        const frame = await sharp(gif, { page: 0 }).png().toBuffer();
        dataUrl = `data:image/png;base64,${frame.toString('base64')}`;
    } catch (e) {
        dataUrl = null;
    }
    spriteDataCache.set(key, dataUrl);
    if (spriteDataCache.size > SPRITE_CACHE_LIMIT) spriteDataCache.delete(spriteDataCache.keys().next().value);
    return dataUrl;
}

async function itemSpriteDataUrl(
    { map, positions, animTokens, sheet, mcPositions, mcSheet },
    itemKey,
    itemName,
    baseItem,
    decodedSheets
) {
    const spriteKey = findSpriteKey(map, itemKey, itemName);
    const pos = spriteKey && positions[spriteKey];
    if (pos) {
        if (animTokens.has(spriteKey)) return animatedSpriteDataUrl(spriteKey);
        return cropSprite('items', sheet, pos, decodedSheets);
    }
    // Fall back to the vanilla Minecraft texture for the item's base material.
    if (baseItem) {
        const mcKey = getMinecraftTextureKey(baseItem);
        const mcPos = mcPositions[mcKey];
        if (mcPos) return cropSprite('minecraft', mcSheet, mcPos, decodedSheets);
    }
    return null;
}

function Stars({ filled, max, size = 12 }) {
    const count = Math.max(0, Math.min(max, Number(filled) || 0));
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            {Array.from({ length: max }, (_, i) => (
                <svg key={i} width={size} height={size} viewBox="0 0 576 512">
                    <path d={STAR_PATH} fill={i < count ? STAR : 'rgba(255,255,255,0.15)'} />
                </svg>
            ))}
        </div>
    );
}

function MasterworkStars({ tier, masterwork }) {
    const max = MAX_MASTERWORK[tier];
    if (!max) return null;
    return <Stars filled={masterwork} max={max} />;
}

function EmojiTitle({ text, seahorse, fontSize = 30 }) {
    const value = typeof text === 'string' ? text : '';
    if (!seahorse || !/:seahorse:/i.test(value)) {
        return <div style={{ fontSize, fontWeight: 800, color: TEXT, lineHeight: 1.2 }}>{value}</div>;
    }
    const parts = value.split(/(:seahorse:)/i);
    return (
        <div
            style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 4,
                fontSize,
                fontWeight: 800,
                color: TEXT,
                lineHeight: 1.2,
            }}
        >
            {parts.map((part, index) =>
                part.toLowerCase() === ':seahorse:' ? (
                    <img
                        key={index}
                        src={seahorse}
                        width={fontSize}
                        height={fontSize}
                        style={{ width: fontSize, height: fontSize, objectFit: 'contain' }}
                    />
                ) : (
                    <span key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        {part}
                    </span>
                )
            )}
        </div>
    );
}

function EquipmentGrid({ itemLines, size = 56 }) {
    const CELL_W = 340;
    const rows = [];
    for (let i = 0; i < itemLines.length; i += 2) {
        rows.push(itemLines.slice(i, i + 2));
    }
    return (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
            {rows.map((pair, ri) => (
                <div key={ri} style={{ display: 'flex', marginTop: ri === 0 ? 6 : 8 }}>
                    {pair.map(({ label, name, img, ex, tier, masterwork }) => (
                        <div key={label} style={{ display: 'flex', width: CELL_W, marginRight: 10 }}>
                            {img ? (
                                <img src={img} width={size} height={size} style={{ imageRendering: 'pixelated' }} />
                            ) : (
                                <div
                                    style={{
                                        width: size,
                                        height: size,
                                        border: `1px solid ${BORDER}`,
                                        borderRadius: 8,
                                    }}
                                />
                            )}
                            <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 10 }}>
                                <div style={{ fontSize: 11, letterSpacing: 1.5, color: DIM, fontWeight: 700 }}>
                                    {label.toUpperCase()}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', fontSize: 16 }}>
                                    {ex && (
                                        <div
                                            style={{
                                                color: ACCENT,
                                                fontWeight: 800,
                                                letterSpacing: 1,
                                                marginRight: 5,
                                            }}
                                        >
                                            EX
                                        </div>
                                    )}
                                    <div style={{ color: name ? TEXT : DIM, fontWeight: name ? 600 : 400 }}>
                                        {name || EMBED_CARD_TEXT.build.labels.none}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', marginTop: 3 }}>
                                    {name && tier && masterwork != null && (
                                        <>
                                            <MasterworkStars tier={tier} masterwork={masterwork} />
                                            <div style={{ color: DIM, fontSize: 12, marginLeft: 7 }}>
                                                {displayTier(tier)}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}

function SkillChips({ skills, color, enhancedIds }) {
    const sorted = [...skills].sort((a, b) => (enhancedIds.has(b.id) ? 1 : 0) - (enhancedIds.has(a.id) ? 1 : 0));
    return (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {sorted.map((s) => {
                const enhanced = enhancedIds.has(s.id);
                const chipColor = enhanced ? SKILL_ENH : color;
                return (
                    <div
                        key={s.id}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            border: `1px solid ${BORDER}`,
                            borderRadius: 8,
                            background: PANEL,
                            padding: '2px 7px',
                            fontSize: 13,
                            color: chipColor,
                        }}
                    >
                        <span style={{ fontWeight: 600 }}>{s.name || s.shortName || s.id}</span>
                        <span style={{ fontWeight: 800 }}>
                            {s.points}
                            {enhanced ? '*' : ''}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}

function SkillPanel({ data }) {
    const labels = EMBED_CARD_TEXT.skillSet.labels;
    const baseSkills = data.skills || [];
    const specSkills = data.specSkills || [];
    const enhancedIds = new Set((data.enhancements || []).map((e) => (typeof e === 'string' ? e : e.id)));
    if (baseSkills.length === 0 && specSkills.length === 0) return null;
    const treeHeader = (label, showLegend) => (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 12, letterSpacing: 2, color: DIM, fontWeight: 700 }}>{label}</span>
            {showLegend && <span style={{ fontSize: 11, color: DIM }}>(* is enhanced)</span>}
        </div>
    );
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {baseSkills.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {treeHeader((data.className || labels.class).toUpperCase(), true)}
                    <SkillChips skills={baseSkills} color={SKILL_BASE} enhancedIds={enhancedIds} />
                </div>
            )}
            {specSkills.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {treeHeader((data.spec || labels.spec).toUpperCase(), false)}
                    <SkillChips skills={specSkills} color={SKILL_SPEC} enhancedIds={enhancedIds} />
                </div>
            )}
        </div>
    );
}

// Delve infusion chips (slot label + infusion name), rendered from DB state
// in slot order MH > OH > Helm > Chest > Legs > Boots (the saved state stores
// them alphabetically, so the panel reorders instead of trusting key order).
// `points` (optional, shared sets only) appends each infusion's level.
function InfusionPanel({ infusions, points }) {
    const SLOT_SHORT = {
        mainhand: 'MH',
        offhand: 'OH',
        helmet: 'HELM',
        chestplate: 'CHEST',
        leggings: 'LEGS',
        boots: 'BOOTS',
    };
    const SLOT_ORDER = ['mainhand', 'offhand', 'helmet', 'chestplate', 'leggings', 'boots'];
    const entries = SLOT_ORDER.map((slot) => [slot, infusions && infusions[slot]]).filter(([, v]) => v && v !== 'None');
    if (entries.length === 0) return null;
    return (
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 10 }}>
            <div style={{ fontSize: 12, letterSpacing: 2, color: DIM, fontWeight: 700, marginBottom: 4 }}>
                INFUSIONS
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {entries.map(([slot, name]) => (
                    <div
                        key={slot}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            border: `1px solid ${BORDER}`,
                            borderRadius: 8,
                            background: PANEL,
                            padding: '2px 7px',
                            fontSize: 13,
                            color: SKILL_ENH,
                        }}
                    >
                        <span style={{ fontSize: 10, letterSpacing: 1, color: DIM, fontWeight: 700 }}>
                            {SLOT_SHORT[slot] || slot.toUpperCase()}
                        </span>
                        <span style={{ fontWeight: 600 }}>{name}</span>
                        {points && points[slot] ? (
                            <span style={{ fontSize: 11, color: DIM, fontWeight: 700 }}>Lv {points[slot]}</span>
                        ) : null}
                    </div>
                ))}
            </div>
        </div>
    );
}

function InfoItem({ label, value }) {
    return (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
            <div style={{ fontSize: 12, letterSpacing: 1.5, color: DIM, fontWeight: 700 }}>{label}</div>
            <div style={{ fontSize: 17, color: TEXT, fontWeight: 700 }}>{value}</div>
        </div>
    );
}

// Base-site card, used when a link has no (or an invalid/expired) build/set.
async function baseCardResponse() {
    const favicon = await getFaviconDataUrl();
    const brand = EMBED_CARD_TEXT.brand || {};
    return new ImageResponse(
        <div
            style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: EMBED_BG,
                color: TEXT,
                fontFamily: 'sans-serif',
            }}
        >
            {favicon && <img src={favicon} width={96} height={96} style={{ imageRendering: 'pixelated' }} />}
            <div style={{ fontSize: 28, letterSpacing: 8, color: ACCENT, fontWeight: 700, marginTop: 28 }}>
                {brand.siteName}
            </div>
            <div style={{ fontSize: 44, fontWeight: 800, color: TEXT, marginTop: 10 }}>{brand.fallbackTitle}</div>
        </div>,
        { width: 1200, height: 630 }
    );
}

// Shared skill/infusion set card: the same skill panel the build embeds use,
// with the set's class/spec/points and (for delve sets) its infusions.
async function setCardResponse(setId, origin) {
    const row = getPublicSkillSet(setId);
    if (!row) return baseCardResponse();
    const cardText = EMBED_CARD_TEXT.skillSet;
    const labels = cardText.labels;

    const skillsData = await getSkillsData();
    const setData = getSetPreviewData(row, skillsData);
    const isDelve = row.kind === 'delve';
    const totalSkillPoints = setData.skills.reduce((sum, s) => sum + (Number(s.points) || 0), 0);
    const totalSpecPoints = setData.specSkills.reduce((sum, s) => sum + (Number(s.points) || 0), 0);
    const humanClass = row.className ? row.className.charAt(0).toUpperCase() + row.className.slice(1) : null;
    const avatarUrl = resolveAuthorAvatarUrl(row.userId, row.authorAvatar, origin);
    const avatarDataUrl = avatarUrl ? await getAvatarDataUrl(avatarUrl) : null;
    const seahorse = /:seahorse:/i.test(row.name || '') ? await getSeahorseDataUrl() : null;

    return new ImageResponse(
        <div
            style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                background: EMBED_BG,
                color: TEXT,
                padding: '28px 40px',
                boxSizing: 'border-box',
                fontFamily: 'sans-serif',
            }}
        >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <EmojiTitle text={row.name} seahorse={seahorse} />
                <div style={{ fontSize: 12, letterSpacing: 2, color: DIM, fontWeight: 700 }}>
                    {isDelve ? cardText.delveEyebrow : cardText.eyebrow}
                </div>
            </div>

            {!isDelve && (humanClass || row.spec || totalSkillPoints > 0 || totalSpecPoints > 0) && (
                <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {humanClass && <InfoItem label={labels.class} value={humanClass} />}
                    {row.spec && <InfoItem label={labels.spec} value={row.spec} />}
                    {totalSkillPoints > 0 && <InfoItem label={labels.skillPoints} value={String(totalSkillPoints)} />}
                    {totalSpecPoints > 0 && <InfoItem label={labels.specPoints} value={String(totalSpecPoints)} />}
                </div>
            )}

            {isDelve ? (
                <InfusionPanel infusions={setData.infusions} points={setData.points} />
            ) : (
                <SkillPanel data={setData} />
            )}

            {isDelve && setData.revelation && (
                <div style={{ display: 'flex', marginTop: 10 }}>
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            border: `1px solid ${BORDER}`,
                            borderRadius: 8,
                            background: PANEL,
                            padding: '2px 7px',
                            fontSize: 13,
                            color: SKILL_ENH,
                            fontWeight: 600,
                        }}
                    >
                        {labels.revelation}
                    </div>
                </div>
            )}

            {!isDelve && setData.czAbilities.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 10 }}>
                    <div style={{ fontSize: 12, letterSpacing: 2, color: DIM, fontWeight: 700 }}>{labels.abilities}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {setData.czAbilities.map((name) => (
                            <div
                                key={name}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    border: `2px solid ${CZ_COLOR}`,
                                    borderRadius: 8,
                                    background: PANEL,
                                    padding: '3px 8px',
                                    fontSize: 13,
                                    color: TEXT,
                                    fontWeight: 700,
                                }}
                            >
                                {name}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {row.authorName && (
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 'auto',
                        paddingTop: 10,
                        borderTop: `1px solid ${BORDER}`,
                    }}
                >
                    {avatarDataUrl && (
                        <img
                            src={avatarDataUrl}
                            width={26}
                            height={26}
                            style={{ borderRadius: 999, objectFit: 'cover' }}
                        />
                    )}
                    <div style={{ fontSize: 14, color: MUTED, fontWeight: 600 }}>{row.authorName}</div>
                    <div style={{ fontSize: 10, letterSpacing: 2, color: DIM, fontWeight: 700, marginLeft: 4 }}>
                        {labels.author}
                    </div>
                </div>
            )}
        </div>,
        { width: 1200, height: 630 }
    );
}

const MANA_BADGES = {
    N: { color: '#c8c8c8', foreground: '#0d0d13' },
    A: { color: '#87c3f5', foreground: '#0d0d13' },
    D: { color: '#b07acc', foreground: '#0d0d13' },
    E: { color: '#96dc96', foreground: '#0d0d13' },
    F: { color: '#ff8a65', foreground: '#0d0d13' },
    L: { color: '#ffd24a', foreground: '#0d0d13' },
    W: { color: '#5aa9e6', foreground: '#0d0d13' },
};

const MANA_BADGE_FILE_LETTERS = {
    air: 'A',
    darkness: 'D',
    earth: 'E',
    fire: 'F',
    light: 'L',
    water: 'W',
};

function manaBadge(letter) {
    const upper = String(letter || '').toUpperCase();
    const fallback = { color: '#b7a47e', foreground: '#0d0d13' };
    return { letter: upper || 'N', ...(MANA_BADGES[upper] || fallback) };
}

function costTokenBadge(token) {
    if (String(token?.file || '').startsWith('cost_')) return manaBadge('N');
    const fromFile = MANA_BADGE_FILE_LETTERS[token?.file];
    if (fromFile) return manaBadge(fromFile);
    return manaBadge(String(token?.label || '').trim().charAt(0));
}

function formatEmbedDescription(text) {
    return String(text || '')
        .replace(/\r\n/g, '\n')
        .replace(/\{([^}]+)\}/g, (_, raw) => {
            const token = String(raw || '').trim();
            if (/^\d+$/.test(token)) return 'N';
            const upper = token.toUpperCase();
            if (MANA_INFO[upper]) return upper;
            return token;
        })
        .replace(/\n{2,}/g, '\n')
        .trim();
}

const deckImageCache = new Map();

async function getDeckImageDataUrl(relativePath, width = 160) {
    const key = `${relativePath}:${width}`;
    let filePath = null;
    let mtimeMs = 0;
    try {
        filePath = path.join(process.cwd(), 'public', ...relativePath.split('/'));
        mtimeMs = (await fs.stat(filePath)).mtimeMs;
    } catch {
        filePath = null;
    }
    const cached = deckImageCache.get(key);
    if (cached && cached.mtimeMs === mtimeMs) {
        return cached.value;
    }
    let value = null;
    if (filePath) {
        try {
            const source = await fs.readFile(filePath);
            const buffer = await sharp(source)
                .resize({ width, withoutEnlargement: true })
                .png()
                .toBuffer();
            value = `data:image/png;base64,${buffer.toString('base64')}`;
        } catch {
            value = null;
        }
    }
    deckImageCache.delete(key);
    deckImageCache.set(key, { mtimeMs, value });
    if (deckImageCache.size > 240) {
        const oldest = deckImageCache.keys().next().value;
        deckImageCache.delete(oldest);
    }
    return value;
}

async function deckCardResponse(shownRow) {
    try {
        const cardText = EMBED_CARD_TEXT.deck;
        const labels = cardText.labels;
        const title = shownRow.name || cardText.titleFallback;
        let deckState = shownRow.parsedState;
        if (!deckState) {
            try {
                deckState = JSON.parse(shownRow.state || '{}');
            } catch {
                deckState = {};
            }
        }
        const rawDeck = deckState?.deck || {};
        const { cards = [] } = await fetchRunestoneCards();
        const cardById = new Map(cards.map((card) => [Number(card.id), card]));
        const entries = Object.entries(rawDeck)
            .map(([id, copies]) => ({ card: cardById.get(Number(id)), copies: Math.max(0, Number(copies) || 0) }))
            .filter((entry) => entry.card && entry.copies > 0);
        const counts = { normal: 0, elite: 0, artifact: 0, spell: 0, total: 0 };
        const sums = { total: 0, nihilo: 0, A: 0, D: 0, E: 0, F: 0, L: 0, W: 0 };
        for (const { card, copies } of entries) {
            counts.total += copies;
            if (card.type === 'Mob') {
                if (card.tier === 'Normal') counts.normal += copies;
                else counts.elite += copies;
            } else if (card.type === 'Artifact') {
                counts.artifact += copies;
            } else if (card.type === 'Spell') {
                counts.spell += copies;
            }
            const parsed = parseCost(card.cost);
            sums.total += parsed.total * copies;
            sums.nihilo += (parsed.nihilo || 0) * copies;
            for (const color of MANA_COLORS) sums[color] += (parsed[color] || 0) * copies;
        }
        const average = counts.total > 0 ? sums.total / counts.total : 0;
        const manaEntries = [];
        if (counts.total > 0 && sums.nihilo > 0) {
            manaEntries.push({
                key: 'nihilo',
                label: labels.nihilo,
                letter: 'N',
                value: sums.nihilo / counts.total,
            });
        }
        for (const color of MANA_COLORS) {
            if (!counts.total || sums[color] <= 0) continue;
            const info = MANA_INFO[color];
            manaEntries.push({
                key: color,
                label: info.name,
                letter: color,
                value: sums[color] / counts.total,
            });
        }
        const boss = entries.find((entry) => entry.card.tier === 'Boss')?.card || null;
        let bossArt = null;
        let bossCostBadges = [];
        if (boss) {
            bossArt = await getDeckImageDataUrl(`runestone-cards/art/${boss.id}.webp`, 440);
            bossCostBadges = costTokensList(boss.cost).map((token) => ({
                file: token.file,
                label: token.label,
                ...costTokenBadge(token),
            }));
        }
        const summaryItems = [
            { label: labels.normal, value: counts.normal },
            { label: labels.elitesAndBosses, value: counts.elite },
            { label: labels.artifacts, value: counts.artifact },
            { label: labels.spells, value: counts.spell },
            { label: labels.deckTotal, value: counts.total, highlight: true },
        ];
        const bossAccent = boss?.accent || '#b7a47e';
        const description = boss ? formatEmbedDescription(boss.description) : '';
        const seahorse = /:seahorse:/i.test(title) ? await getSeahorseDataUrl() : null;
        return new ImageResponse(
            (
                <div
                    style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        background: EMBED_BG,
                        color: TEXT,
                        padding: '28px 40px',
                        boxSizing: 'border-box',
                        fontFamily: 'sans-serif',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'baseline',
                            gap: 12,
                            flexWrap: 'wrap',
                            marginBottom: 18,
                        }}
                    >
                        <EmojiTitle text={title} seahorse={seahorse} />
                        <div style={{ fontSize: 12, letterSpacing: 2, color: DIM, fontWeight: 700 }}>
                            {cardText.eyebrow}
                        </div>
                    </div>

                    <div style={{ display: 'flex', flex: 1, gap: 18, minHeight: 0 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 14, minWidth: 0 }}>
                            <div
                                style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    background: PANEL,
                                    border: `2px solid ${BORDER}`,
                                    borderRadius: 8,
                                    padding: 14,
                                }}
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        fontSize: 13,
                                        letterSpacing: 2,
                                        color: DIM,
                                        fontWeight: 700,
                                        marginBottom: 10,
                                    }}
                                >
                                    {labels.averageMana}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px 0' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                            <div style={{ display: 'flex', fontSize: 10, letterSpacing: 1.1, color: DIM, fontWeight: 700 }}>
                                                {labels.total}
                                            </div>
                                            <div style={{ display: 'flex', fontSize: 26, fontWeight: 800, lineHeight: 1.05 }}>
                                                {average.toFixed(1)}
                                            </div>
                                        </div>
                                    </div>
                                    {manaEntries.map((entry, index) => (
                                        <div
                                            key={entry.key}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 5,
                                                paddingLeft: index === 0 ? 0 : 6,
                                                marginLeft: index === 0 ? 0 : 6,
                                                borderLeft: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.12)',
                                            }}
                                        >
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    width: 30,
                                                    height: 30,
                                                    flexShrink: 0,
                                                    borderRadius: 7,
                                                    background: manaBadge(entry.letter).color,
                                                    color: manaBadge(entry.letter).foreground,
                                                    fontSize: 16,
                                                    fontWeight: 800,
                                                    lineHeight: 1,
                                                }}
                                            >
                                                {entry.letter}
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                <div style={{ display: 'flex', fontSize: 10, letterSpacing: 0.8, color: MUTED, fontWeight: 700 }}>
                                                    {entry.label.toUpperCase()}
                                                </div>
                                                <div style={{ display: 'flex', fontSize: 22, fontWeight: 800, lineHeight: 1.05 }}>
                                                    {entry.value.toFixed(1)}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div
                                style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    flex: 1,
                                    background: PANEL,
                                    border: `2px solid ${BORDER}`,
                                    borderRadius: 8,
                                    padding: 14,
                                }}
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        fontSize: 13,
                                        letterSpacing: 2,
                                        color: DIM,
                                        fontWeight: 700,
                                        marginBottom: 10,
                                    }}
                                >
                                    {labels.deckSummary}
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 0' }}>
                                    {summaryItems.map((item, index) => (
                                        <div
                                            key={item.label}
                                            style={{
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: 4,
                                                paddingLeft: index === 0 ? 0 : 20,
                                                marginLeft: index === 0 ? 0 : 20,
                                                borderLeft: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.12)',
                                            }}
                                        >
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    fontSize: 30,
                                                    fontWeight: 800,
                                                    lineHeight: 1,
                                                    color: item.highlight ? ACCENT : TEXT,
                                                }}
                                            >
                                                {item.value}
                                            </div>
                                            <div style={{ display: 'flex', fontSize: 10, letterSpacing: 0.8, color: MUTED, fontWeight: 700 }}>
                                                {item.label.toUpperCase()}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {counts.total === 0 ? (
                                    <div style={{ display: 'flex', fontSize: 13, color: MUTED, marginTop: 12 }}>
                                        {labels.emptyDeck}
                                    </div>
                                ) : null}
                            </div>
                        </div>

                        <div style={{ display: 'flex', width: 300, flexShrink: 0, alignItems: 'stretch' }}>
                            {boss ? (
                                <div
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        width: 300,
                                        height: '100%',
                                        borderRadius: 8,
                                        boxSizing: 'border-box',
                                        border: '2px solid ' + bossAccent,
                                        overflow: 'hidden',
                                        background: PANEL,
                                    }}
                                >
                                    <div
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            padding: '11px 14px 13px',
                                            background: 'rgba(255,255,255,0.06)',
                                            minHeight: 52,
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: 'flex',
                                                fontSize: 17,
                                                fontWeight: 800,
                                                textAlign: 'center',
                                                lineHeight: 1.15,
                                                color: TEXT,
                                            }}
                                        >
                                            {boss.name}
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 7 }}>
                                            {bossCostBadges.map((token, index) => (
                                                <div
                                                    key={`${token.file}-${index}`}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        width: 19,
                                                        height: 19,
                                                        borderRadius: 4,
                                                        background: token.color,
                                                        color: token.foreground,
                                                        fontSize: 11,
                                                        fontWeight: 800,
                                                        lineHeight: 1,
                                                    }}
                                                >
                                                    {token.letter}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    {bossArt ? (
                                        <img
                                            src={bossArt}
                                            width={296}
                                            height={220}
                                            style={{
                                                width: 296,
                                                height: 220,
                                                objectFit: 'contain',
                                                background: '#0b0b0b',
                                            }}
                                        />
                                    ) : (
                                        <div
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                width: 296,
                                                height: 220,
                                                background: '#0b0b0b',
                                                color: DIM,
                                                fontSize: 14,
                                            }}
                                        >
                                            {labels.noArtwork}
                                        </div>
                                    )}
                                    <div
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 7,
                                            padding: '11px 14px 13px',
                                            minHeight: 0,
                                        }}
                                    >
                                        {boss.power !== undefined || boss.health !== undefined ? (
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                                                    <span style={{ fontSize: 9, letterSpacing: 1, color: DIM, fontWeight: 700 }}>
                                                        {labels.power}
                                                    </span>
                                                    <span style={{ fontSize: 20, fontWeight: 800, color: '#f7cc3d' }}>
                                                        {boss.power ?? '-'}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                                                    <span style={{ fontSize: 9, letterSpacing: 1, color: DIM, fontWeight: 700 }}>
                                                        {labels.health}
                                                    </span>
                                                    <span style={{ fontSize: 20, fontWeight: 800, color: '#e22727' }}>
                                                        {boss.health ?? '-'}
                                                    </span>
                                                </div>
                                            </div>
                                        ) : null}
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                                            <div style={{ display: 'flex', fontSize: 10, letterSpacing: 1.1, color: MUTED, fontWeight: 700 }}>
                                                {String(boss.tierRaw || `${boss.tier || ''} ${boss.type || ''}`)
                                                    .trim()
                                                    .toUpperCase()}
                                            </div>
                                            {boss.species?.length ? (
                                                <div style={{ display: 'flex', fontSize: 10, color: DIM }}>
                                                    {boss.species.join(' / ')}
                                                </div>
                                            ) : null}
                                        </div>
                                        {description ? (
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    fontSize: 10,
                                                    lineHeight: 1.35,
                                                    color: MUTED,
                                                    overflow: 'hidden',
                                                    maxHeight: 56,
                                                    whiteSpace: 'pre-line',
                                                }}
                                            >
                                                {description}
                                            </div>
                                        ) : null}
                                    </div>
                                </div>
                            ) : (
                                <div
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: 300,
                                        height: '100%',
                                        borderRadius: 8,
                                        border: `2px solid ${BORDER}`,
                                        background: PANEL,
                                        color: DIM,
                                        fontSize: 14,
                                        textAlign: 'center',
                                    }}
                                >
                                    <div style={{ display: 'flex', fontSize: 13, letterSpacing: 1.4, fontWeight: 700 }}>
                                        {labels.noBoss}
                                    </div>
                                    <div style={{ display: 'flex', fontSize: 12, color: MUTED, marginTop: 8 }}>
                                        {labels.noBossHint}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            ),
            { width: 1200, height: 630 }
        );
    } catch {
        return baseCardResponse();
    }
}

export async function GET(request) {
    const limited = limitRequest({
        request,
        bucket: 'og-render',
        limit: 60,
        windowMs: 60 * 1000,
        hint: 'Too many preview images, try again shortly.',
    });
    if (limited) return limited;

    const { searchParams } = new URL(request.url);
    const build = searchParams.get('build');
    const buildId = searchParams.get('id');
    const setId = searchParams.get('set');

    // Shared skill/infusion sets (the /builder?set=<id> links) render with
    // the same skill panel the build cards use. Site-relative avatars are
    // fetched from the pinned public origin (never from the request Host).
    const publicBase = process.env.STS_PUBLIC_BASE_URL ? process.env.STS_PUBLIC_BASE_URL.replace(/\/+$/, '') : null;
    const origin = publicBase || null;
    if (setId) {
        // Sets carry the data version in their embed URL (?v=) like builds do.
        const version = searchParams.get('v') || '0';
        return respondCached(`set:${setId}:${version}`, searchParams.has('v'), () => setCardResponse(setId, origin));
    }

    const deckId = searchParams.get('deck');
    if (deckId) {
        const row = getDeck(deckId, { includeDeleted: true });
        if (!row) return respondCached('base', false, () => baseCardResponse());
        const currentRevision = Number(row.revision) || 1;
        const requestedRevision = Number(searchParams.get('v'));
        let shownRow = row;
        let shownRevision = currentRevision;
        if (Number.isInteger(requestedRevision) && requestedRevision > 0 && requestedRevision !== currentRevision) {
            const snapshot = getDeckRevision(row.id, requestedRevision);
            if (!snapshot) return respondCached('base', false, () => baseCardResponse());
            shownRow = snapshot;
            shownRevision = requestedRevision;
        }
        return respondCached(`deck:${row.id}:${shownRevision}`, true, () => deckCardResponse(shownRow));
    }

    // Saved builds can be rendered by DB id: the token alone can't carry the
    // delve infusions, which live in the DB state.
    let savedState = null;
    // The build author (name + Discord avatar) for the embed, from the author
    // snapshot taken at publicise time. Hidden entirely for anonymous posts.
    let author = null;
    // Cache identity: a raw token is content-addressed (immutable), a DB build
    // is identified by its revision.
    let cacheKey = null;
    let cacheImmutable = false;
    let token = null;
    if (build) {
        token = build;
        cacheKey = `token:${createHash('sha1').update(build).digest('hex')}`;
        cacheImmutable = true;
    } else if (buildId) {
        // Deleted builds keep their OG embed so old shared links still preview.
        const row = getBuild(buildId, { includeDeleted: true });
        if (row) {
            // ?v=<revision> renders that stored revision (old shared links);
            // the current revision (or an unknown one) renders the live row.
            const currentRevision = Number(row.revision) || 1;
            const requestedRevision = Number(searchParams.get('v'));
            const revisionRow =
                Number.isInteger(requestedRevision) && requestedRevision > 0 && requestedRevision !== currentRevision
                    ? getBuildRevision(row.id, requestedRevision)
                    : null;
            const shown = revisionRow || row;
            token = shown.token;
            savedState = shown.parsedState;
            cacheKey = `id:${row.id}:${revisionRow ? requestedRevision : currentRevision}`;
            cacheImmutable = true;
            if (row.is_public === 1 && row.anonymous !== 1 && row.author_name) {
                author = { name: row.author_name };
                if (row.user_id && row.author_avatar) {
                    author.avatarUrl = resolveAuthorAvatarUrl(row.user_id, row.author_avatar, origin);
                }
            }
        }
    }

    // The same build renders differently after a weekly item update (sprites,
    // stats), so the data versions are part of the cache key too. Two file
    // stats, cheap enough to do even on a cache hit.
    const [itemsVersion, skillsVersion] = await Promise.all([getItemDataVersion(), getSkillsVersion()]);
    const spriteVersion = getSpritesheetVersion();
    const dataVersion = `${itemsVersion}:${skillsVersion}:${spriteVersion}`;

    // No build at all: a simple base-site card with the favicon.
    if (!token || !cacheKey) {
        return respondCached('base', false, () => baseCardResponse());
    }

    // Everything below only runs on a cache miss: the weekly data updates are
    // rare and the save routes pre-render the current revision, so the common
    // crawl is served straight from the cache.
    return respondCached(`${cacheKey}:${dataVersion}`, cacheImmutable, async () => {
        const [itemData, skillsData] = await Promise.all([getItemData(), getSkillsData()]);
        const data = getLinkPreviewData(token, itemData, skillsData);
        // Invalid token: the base-site card.
        if (!data) return baseCardResponse();
        const cardText = EMBED_CARD_TEXT.build;
        const labels = cardText.labels;

        const fontStyle = { fontFamily: 'sans-serif' };

        const title = getEffectiveBuildName(data, null) || cardText.titleFallback;
        const seahorse = /:seahorse:/i.test(title) ? await getSeahorseDataUrl() : null;
        const className = data.className || null;
        const spec = data.spec || null;
        const region = data.region;
        const regionDisplay = data.regionLabel || ([1, 2, 3].includes(region) ? `R${region}` : null);
        const totalSkillPoints = (data.skills || []).reduce((sum, s) => sum + (Number(s.points) || 0), 0);
        const totalSpecPoints = (data.specSkills || []).reduce((sum, s) => sum + (Number(s.points) || 0), 0);
        const hasCz = (data.czAbilities || []).length > 0;
        // Class skills don't exist inside Celestial Zenith / Darkest Depths.
        const hasBuildInfo = (className || spec || totalSkillPoints > 0 || totalSpecPoints > 0) && !hasCz;
        const hasInfusions = Object.values((savedState && savedState.infusions) || {}).some((v) => v && v !== 'None');

        const spriteInfo = await getSpriteInfo(spriteVersion);
        // Per-render sheet decode memo (see decodeSheet): the equipment slots
        // below all crop from the same sheets.
        const decodedSheets = new Map();
        const avatarDataUrl = author?.avatarUrl ? await getAvatarDataUrl(author.avatarUrl) : null;
        const itemLines = data
            ? await Promise.all(
                  Object.entries(SLOT_LABELS).map(async ([slot, label]) => {
                      const key = data.items[slot];
                      if (key === 'None')
                          return { label, name: null, key: null, img: null, ex: false, tier: null, masterwork: 0 };
                      const item = itemData[key];
                      const rawName = item?.name || key;
                      const ex = Boolean(rawName?.startsWith('EX '));
                      const name = ex ? rawName.replace(/^EX\s+/, '') : rawName;
                      const img = await itemSpriteDataUrl(spriteInfo, key, rawName, item?.base_item, decodedSheets);
                      return {
                          label,
                          name,
                          key,
                          img,
                          ex,
                          tier: item?.tier || null,
                          masterwork: item && item.masterwork != null ? item.masterwork : null,
                      };
                  })
              )
            : null;
        // Valley (1) and Isles (2) - including Darkest Depths - have no charms.
        // Never show the charms panel (or reserve its space) for those regions.
        const charmNames = region > 2 ? data?.charms.items || [] : [];
        const hasCharms = charmNames.length > 0;
        const hasAnyItem = (itemLines || []).some((l) => l.name);
        const hasSkillsOrSpecs =
            (data.skills || []).length > 0 ||
            (data.specSkills || []).length > 0 ||
            Boolean(spec) ||
            totalSkillPoints > 0 ||
            totalSpecPoints > 0;
        const hasAnyExtra =
            data.ascension > 0 ||
            hasCz ||
            hasSkillsOrSpecs ||
            hasInfusions;
        // Scale the item textures up when the card would otherwise have empty
        // space: no charms panel -> 80px, and equipment-only cards (no
        // charms/skills/specs/other panels) -> 120px.
        const textureSize = !hasCharms && hasAnyItem ? (hasAnyExtra ? 80 : 120) : 56;

        return new ImageResponse(
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    background: EMBED_BG,
                    color: TEXT,
                    padding: '28px 40px',
                    boxSizing: 'border-box',
                    ...fontStyle,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                    <EmojiTitle text={title} seahorse={seahorse} />
                </div>

                {hasBuildInfo && (
                    <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {regionDisplay && <InfoItem label={labels.region} value={regionDisplay} />}
                        {className && <InfoItem label={labels.class} value={className} />}
                        {spec && <InfoItem label={labels.spec} value={spec} />}
                        {totalSkillPoints > 0 && <InfoItem label={labels.skillPoints} value={String(totalSkillPoints)} />}
                        {totalSpecPoints > 0 && <InfoItem label={labels.specPoints} value={String(totalSpecPoints)} />}
                    </div>
                )}

                {data.ascension > 0 && (
                    <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <InfoItem label={labels.ascension} value={String(data.ascension)} />
                    </div>
                )}

                {!hasCz && <SkillPanel data={data} />}

                <InfusionPanel infusions={savedState && savedState.infusions} />

                {hasCz && data.czAbilities.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 10 }}>
                        <div style={{ fontSize: 12, letterSpacing: 2, color: DIM, fontWeight: 700 }}>
                            {region === 2 ? labels.ddAbilities : labels.czAbilities}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {data.czAbilities.map((name) => (
                                <div
                                    key={name}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        border: `2px solid ${CZ_COLOR}`,
                                        borderRadius: 8,
                                        background: PANEL,
                                        padding: '3px 8px',
                                    }}
                                >
                                    <span style={{ fontSize: 13, color: TEXT, fontWeight: 700 }}>{name}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div style={{ display: 'flex', gap: 18, marginTop: 'auto', paddingTop: 10 }}>
                    <div
                        style={{
                            flex: 1,
                            border: `2px solid ${BORDER}`,
                            borderRadius: 8,
                            background: PANEL,
                            padding: 14,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                        }}
                    >
                        <div style={{ fontSize: 13, letterSpacing: 2, color: DIM, fontWeight: 700 }}>{labels.equipment}</div>
                        <EquipmentGrid itemLines={itemLines} size={textureSize} />
                    </div>

                    {charmNames.length > 0 && (
                        <div
                            style={{
                                width: 330,
                                border: `2px solid ${BORDER}`,
                                borderRadius: 8,
                                background: PANEL,
                                padding: 14,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    fontSize: 14,
                                    letterSpacing: 2,
                                    color: DIM,
                                    fontWeight: 700,
                                }}
                            >
                                <span>{`${labels.charms} ${String(data.charms.totalPower)}/12`}</span>
                                <svg width={12} height={12} viewBox="0 0 576 512">
                                    <path d={STAR_PATH} fill={STAR} />
                                </svg>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                {charmNames.map((c, i) => (
                                    <div
                                        key={i}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            marginBottom: 3,
                                        }}
                                    >
                                        <div
                                            style={{
                                                fontSize: 13,
                                                color: TEXT,
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                flex: 1,
                                                minWidth: 0,
                                            }}
                                        >
                                            {c.name}
                                        </div>
                                        {c.power != null && (
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    flexShrink: 0,
                                                    alignItems: 'center',
                                                    gap: 2,
                                                }}
                                            >
                                                <Stars filled={c.power} max={c.power} size={9} />
                                                <div style={{ color: DIM, fontSize: 11, marginLeft: 4 }}>
                                                    {String(c.power)}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {author && (
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            marginTop: 12,
                            paddingTop: 10,
                            borderTop: `1px solid ${BORDER}`,
                        }}
                    >
                        {avatarDataUrl && (
                            <img
                                src={avatarDataUrl}
                                width={26}
                                height={26}
                                style={{ borderRadius: 999, objectFit: 'cover' }}
                            />
                        )}
                        <div style={{ fontSize: 14, color: MUTED, fontWeight: 600 }}>{author.name}</div>
                        <div style={{ fontSize: 10, letterSpacing: 2, color: DIM, fontWeight: 700, marginLeft: 4 }}>
                            {labels.author}
                        </div>
                    </div>
                )}
            </div>,
            { width: 1200, height: 630 }
        );
    });
}
