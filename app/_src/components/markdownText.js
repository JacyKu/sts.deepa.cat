import React from 'react';
import { parseMarkdown } from '../utils/markdown';
import styles from '../styles/MarkdownText.module.css';
import emojiStyles from '../styles/EmojiText.module.css';

function renderInline(nodes, prefix) {
    return nodes.map((node, index) => {
        const key = prefix + '-' + index;
        switch (node.type) {
            case 'text':
                return <React.Fragment key={key}>{node.value}</React.Fragment>;
            case 'br':
                return <br key={key} />;
            case 'code':
                return (
                    <code key={key} className={styles.code}>
                        {node.value}
                    </code>
                );
            case 'strong':
                return <strong key={key}>{renderInline(node.children, key)}</strong>;
            case 'em':
                return <em key={key}>{renderInline(node.children, key)}</em>;
            case 'del':
                return <del key={key}>{renderInline(node.children, key)}</del>;
            case 'emoji':
                return (
                    <img
                        key={key}
                        src={node.src}
                        alt={node.name}
                        title={':' + node.name + ':'}
                        className={emojiStyles.emoji}
                        draggable={false}
                        decoding="async"
                    />
                );
            case 'link': {
                const external = /^(https?:|mailto:)/i.test(node.href);
                return (
                    <a
                        key={key}
                        href={node.href}
                        className={styles.link}
                        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    >
                        {renderInline(node.children, key)}
                    </a>
                );
            }
            default:
                return null;
        }
    });
}

function renderBlocks(blocks, prefix) {
    return blocks.map((block, index) => {
        const key = prefix + '-b' + index;
        switch (block.type) {
            case 'paragraph':
                return <p key={key}>{renderInline(block.children, key)}</p>;
            case 'heading': {
                const Tag = 'h' + block.level;
                return (
                    <Tag key={key} className={styles.heading}>
                        {renderInline(block.children, key)}
                    </Tag>
                );
            }
            case 'code':
                return (
                    <pre key={key} className={styles.pre}>
                        <code>{block.value}</code>
                    </pre>
                );
            case 'list': {
                const Tag = block.ordered ? 'ol' : 'ul';
                return (
                    <Tag key={key} className={styles.list}>
                        {block.items.map((item, itemIndex) => {
                            const itemKey = key + '-i' + itemIndex;
                            return <li key={itemKey}>{renderInline(item, itemKey)}</li>;
                        })}
                    </Tag>
                );
            }
            case 'blockquote':
                return (
                    <blockquote key={key} className={styles.quote}>
                        {renderBlocks(block.blocks, key)}
                    </blockquote>
                );
            case 'hr':
                return <hr key={key} className={styles.hr} />;
            default:
                return null;
        }
    });
}

// Renders the small Markdown subset from utils/markdown as React elements.
// Used for notification banners (moderator text) and build notes (player
// text), so it intentionally never renders raw HTML.
export default function MarkdownText({ text }) {
    if (typeof text !== 'string' || !text) return text ?? null;
    return <div className={styles.root}>{renderBlocks(parseMarkdown(text), 'md')}</div>;
}
