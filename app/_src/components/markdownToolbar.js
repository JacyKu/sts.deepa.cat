'use client';

// A small formatting toolbar for textareas that accept Markdown (build notes
// and moderation notifications). It edits the textarea's own value so it works
// with controlled components and keeps the existing selection.

import React from 'react';
import { useTranslation } from './useTranslation';
import styles from '../styles/MarkdownToolbar.module.css';

const ACTIONS = [
    { action: 'bold', label: 'B', title: 'markdown.bold', className: 'bold' },
    { action: 'italic', label: 'I', title: 'markdown.italic', className: 'italic' },
    { action: 'strike', label: 'S', title: 'markdown.strike', className: 'strike' },
    { action: 'heading', label: 'H', title: 'markdown.heading' },
    { action: 'link', label: 'Link', title: 'markdown.link' },
    { action: 'code', label: 'Code', title: 'markdown.code' },
    { action: 'list', label: 'List', title: 'markdown.list' },
    { action: 'quote', label: 'Quote', title: 'markdown.quote' },
];

function selection(textarea, value) {
    const start = textarea.selectionStart ?? value.length;
    const end = textarea.selectionEnd ?? value.length;
    return { start, end, selected: value.slice(start, end) };
}

function focusSelection(textarea, start, end) {
    requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(start, end);
    });
}

function wrapSelection(textarea, value, onChange, before, after) {
    const { start, end, selected } = selection(textarea, value);
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    focusSelection(textarea, start + before.length, start + before.length + selected.length);
}

// Prefixes/de-prefixes every line touched by the selection. Used for headings,
// bullet lists and quotes, which are line-based in Markdown.
function prefixLines(textarea, value, onChange, prefix, { togglePattern = null } = {}) {
    const { start, end } = selection(textarea, value);
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const pattern = togglePattern || new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const allPrefixed = lines.every((line) => pattern.test(line));
    const nextBlock = allPrefixed
        ? lines.map((line) => line.replace(pattern, '')).join('\n')
        : lines.map((line) => prefix + line).join('\n');
    const next = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
    onChange(next);
    focusSelection(textarea, lineStart, lineStart + nextBlock.length);
}

function insertLink(textarea, value, onChange) {
    const { start, end, selected } = selection(textarea, value);
    const hasSelection = selected.length > 0;
    const label = hasSelection ? selected : 'text';
    const next = value.slice(0, start) + '[' + label + '](url)' + value.slice(end);
    const labelStart = start + 1;
    const urlStart = labelStart + label.length + 2;
    onChange(next);
    // With a selection the user most likely wants to paste/type the URL, so
    // select the placeholder; with no selection the label is the blank part.
    if (hasSelection) focusSelection(textarea, urlStart, urlStart + 3);
    else focusSelection(textarea, labelStart, labelStart + label.length);
}

export default function MarkdownToolbar({ textareaRef, value, onChange }) {
    const t = useTranslation();

    function run(action) {
        const textarea = textareaRef && textareaRef.current;
        if (!textarea) return;
        switch (action) {
            case 'bold':
                wrapSelection(textarea, value, onChange, '**', '**');
                break;
            case 'italic':
                wrapSelection(textarea, value, onChange, '*', '*');
                break;
            case 'strike':
                wrapSelection(textarea, value, onChange, '~~', '~~');
                break;
            case 'code':
                wrapSelection(textarea, value, onChange, '`', '`');
                break;
            case 'heading':
                prefixLines(textarea, value, onChange, '## ', { togglePattern: /^#{1,6} / });
                break;
            case 'list':
                prefixLines(textarea, value, onChange, '- ');
                break;
            case 'quote':
                prefixLines(textarea, value, onChange, '> ');
                break;
            case 'link':
                insertLink(textarea, value, onChange);
                break;
        }
    }

    return (
        <div className={styles.toolbar} role="toolbar" aria-label={t('markdown.toolbar')}>
            {ACTIONS.map((item) => (
                <button
                    key={item.action}
                    type="button"
                    className={`${styles.toolButton} ${item.className ? styles[item.className] : ''}`}
                    title={t(item.title)}
                    aria-label={t(item.title)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => run(item.action)}
                >
                    {item.label}
                </button>
            ))}
        </div>
    );
}
