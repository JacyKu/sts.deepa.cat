// Small, dependency-free Markdown parser used for notification banners and
// build notes. It deliberately covers only the subset that fits in a build
// description: paragraphs, hard line breaks, headings, lists, blockquotes,
// fenced code, inline code, bold/italic/strikethrough, links and the seahorse
// emoji.
//
// It returns a plain AST instead of HTML so callers render it with React:
// user text is never injected as HTML, and link URLs are vetted here.

const EMOJI = {
    seahorse: '/images/emojis/seahorse.png',
};

// Inline syntax, in priority order. Named groups keep the AST dispatch readable
// and let the code-span backreference point at its own delimiter.
const INLINE_SOURCE = [
    /\\(?<esc>[\\`*_{}\[\]()#+\-.!~])/.source,
    /(?<tick>`+)(?<code>[\s\S]*?)\k<tick>/.source,
    /\*\*(?<bold>[\s\S]+?)\*\*/.source,
    /__(?<bold2>[\s\S]+?)__/.source,
    /~~(?<strike>[\s\S]+?)~~/.source,
    /\*(?<em>[^*\n]+?)\*/.source,
    /(?<![\w])_(?<em2>[^_\n]+?)_(?![\w])/.source,
    /\[(?<linkText>[^\]\n]+)\]\((?<linkHref>[^)\s]+)\)/.source,
    /(?<emoji>:[a-z0-9_+-]+:)/i.source,
    /(?<url>https?:\/\/[^\s<>()]+)/i.source,
].join('|');

function newInlineRegex() {
    return new RegExp(INLINE_SOURCE, 'gi');
}

// Only allow links that stay on the site or leave it through a normal web
// protocol. Rejecting everything else (javascript:, data:, protocol-relative
// //host) keeps rendered notes from becoming an XSS vector.
export function safeHref(raw) {
    const url = String(raw || '').trim();
    if (!url) return null;
    if (url.startsWith('//')) return null;
    if (/^(https?:\/\/|mailto:|#|\/(?!\/))/i.test(url)) return url;
    return null;
}

function pushText(nodes, value) {
    if (!value) return;
    const lines = value.split('\n');
    lines.forEach((line, index) => {
        if (index > 0) nodes.push({ type: 'br' });
        if (line) nodes.push({ type: 'text', value: line });
    });
}

export function parseInline(input) {
    const text = String(input ?? '');
    const nodes = [];
    const regex = newInlineRegex();
    let last = 0;
    let match;
    while ((match = regex.exec(text))) {
        if (match.index > last) pushText(nodes, text.slice(last, match.index));
        const g = match.groups || {};

        if (g.esc !== undefined) {
            nodes.push({ type: 'text', value: g.esc });
        } else if (g.code !== undefined) {
            nodes.push({ type: 'code', value: g.code });
        } else if (g.bold !== undefined) {
            nodes.push({ type: 'strong', children: parseInline(g.bold) });
        } else if (g.bold2 !== undefined) {
            nodes.push({ type: 'strong', children: parseInline(g.bold2) });
        } else if (g.strike !== undefined) {
            nodes.push({ type: 'del', children: parseInline(g.strike) });
        } else if (g.em !== undefined) {
            nodes.push({ type: 'em', children: parseInline(g.em) });
        } else if (g.em2 !== undefined) {
            nodes.push({ type: 'em', children: parseInline(g.em2) });
        } else if (g.linkText !== undefined) {
            const href = safeHref(g.linkHref);
            const children = parseInline(g.linkText);
            nodes.push(href ? { type: 'link', href, children } : { type: 'text', value: match[0] });
        } else if (g.emoji !== undefined) {
            const name = g.emoji.slice(1, -1).toLowerCase();
            if (EMOJI[name]) nodes.push({ type: 'emoji', name, src: EMOJI[name] });
            else nodes.push({ type: 'text', value: g.emoji });
        } else if (g.url !== undefined) {
            // Bare URLs: keep trailing punctuation out of the link.
            const trailing = (g.url.match(/[.,;:!?]+$/) || [''])[0];
            const href = trailing ? g.url.slice(0, -trailing.length) : g.url;
            nodes.push({
                type: 'link',
                href,
                auto: true,
                children: [{ type: 'text', value: href }],
            });
            if (trailing) nodes.push({ type: 'text', value: trailing });
        }

        last = regex.lastIndex;
    }
    if (last < text.length) pushText(nodes, text.slice(last));
    return nodes;
}

const FENCE = /^\s{0,3}```\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>/;
const BULLET = /^\s{0,3}[-*+]\s+/;
const ORDERED = /^\s{0,3}\d+[.)]\s+/;

function startsBlock(line) {
    return (
        FENCE.test(line) ||
        HEADING.test(line) ||
        HR.test(line) ||
        QUOTE.test(line) ||
        BULLET.test(line) ||
        ORDERED.test(line)
    );
}

// Block structure. Blocks are separated by blank lines, with the usual
// allowances for lists/quotes/fences that follow text directly.
export function parseMarkdown(source) {
    const text = String(source ?? '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        if (!line.trim()) {
            i += 1;
            continue;
        }

        if (FENCE.test(line)) {
            i += 1;
            const code = [];
            while (i < lines.length && !FENCE.test(lines[i])) {
                code.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) i += 1; // closing fence (or EOF)
            blocks.push({ type: 'code', value: code.join('\n') });
            continue;
        }

        const heading = line.match(HEADING);
        if (heading) {
            blocks.push({
                type: 'heading',
                level: heading[1].length,
                children: parseInline(heading[2].trim()),
            });
            i += 1;
            continue;
        }

        if (HR.test(line)) {
            blocks.push({ type: 'hr' });
            i += 1;
            continue;
        }

        if (QUOTE.test(line)) {
            const inner = [];
            while (i < lines.length && QUOTE.test(lines[i])) {
                inner.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
                i += 1;
            }
            blocks.push({ type: 'blockquote', blocks: parseMarkdown(inner.join('\n')) });
            continue;
        }

        const firstItem = line.match(BULLET) || line.match(ORDERED);
        if (firstItem) {
            const ordered = ORDERED.test(line);
            const strip = ordered ? ORDERED : BULLET;
            const items = [];
            let current = [line.replace(strip, '')];
            i += 1;
            while (i < lines.length && lines[i].trim()) {
                const next = lines[i];
                if (BULLET.test(next) || ORDERED.test(next)) {
                    items.push(parseInline(current.join('\n')));
                    current = [next.replace(BULLET.test(next) ? BULLET : ORDERED, '')];
                    i += 1;
                    continue;
                }
                current.push(next.replace(/^\s{0,3}/, ''));
                i += 1;
            }
            items.push(parseInline(current.join('\n')));
            blocks.push({ type: 'list', ordered, items });
            continue;
        }

        const paragraph = [line];
        i += 1;
        while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
            paragraph.push(lines[i]);
            i += 1;
        }
        blocks.push({ type: 'paragraph', children: parseInline(paragraph.join('\n')) });
    }

    return blocks;
}
