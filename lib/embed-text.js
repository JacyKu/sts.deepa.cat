import pageText from '../embed-text/pages.json';
import cardText from '../embed-text/cards.json';

// Editable embed text lives in apps/sts/embed-text/pages.json (page link
// embeds) and cards.json (labels inside generated card images). Keeping the
// JSON as the source of truth means edits update the real metadata and card
// renders as well as the local debug preview.
export const EMBED_PAGE_TEXT = pageText;
export const EMBED_CARD_TEXT = cardText;

export function getPageEmbedText(pageKey) {
    return (
        EMBED_PAGE_TEXT.pages?.[pageKey] ||
        EMBED_PAGE_TEXT.pages?.home || {
            eyebrow: EMBED_PAGE_TEXT.defaultEyebrow || EMBED_PAGE_TEXT.siteName || 'Spare the Sympathy',
            title: EMBED_PAGE_TEXT.siteName || 'Spare the Sympathy',
            description: '',
        }
    );
}
