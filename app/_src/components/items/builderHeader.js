import React from 'react';
import styles from '../../styles/BuilderHeader.module.css';
import { stripSeahorseShortcode } from '../../utils/buildEmoji';
import { decodeBuildName } from '../../utils/builder/buildUrlCodec';
import { filterBadWords } from '../../utils/badWords';

function setDocumentTitle(name) {
    const text = stripSeahorseShortcode(name);
    document.title = text && text !== 'Monumenta Builder' ? text + ' - Monumenta Builder' : 'Monumenta Builder';
}

// The build name lives in a ref (owned by BuilderPage) so renaming never
// re-renders the (very large) BuildForm. This header keeps the displayed text
// in local state while typing; only the commit writes the ref.
export default function BuilderHeader(data) {
    const [tempText, setTempText] = React.useState('Monumenta Builder');
    // The form only re-renders once per edit session, on the first keystroke.
    // Later keystrokes still update the ref so Save sees the latest name.
    const typingSignalSent = React.useRef(false);

    // Matches the server-side clamp when saving builds.
    const NAME_LIMIT = 50;

    React.useEffect(() => {
        if (data.parentLoaded) {
            let tempName = 'Monumenta Builder';
            // A DB-saved build can carry a display name from "My Builds" renaming.
            const name = data.savedName || decodeBuildName(data.build);
            if (name) {
                // Saved names are stored decoded; some legacy rows stored them
                // percent-encoded, so try one decode - names with a literal "%"
                // (e.g. "100% run") throw and are kept exactly as they are.
                try {
                    tempName = decodeURIComponent(name);
                } catch (e) {
                    tempName = name;
                }
            }
            setTempText(tempName);
            data.buildNameRef.current = tempName;
            setDocumentTitle(tempName);
        }
    }, [data.parentLoaded]);

    // Programmatic name changes (draft restore, reset) arrive through the
    // signal; re-read the ref instead of re-rendering the form.
    React.useEffect(() => {
        if (!data.parentLoaded || !data.nameSignal) return;
        const name = data.buildNameRef.current || 'Monumenta Builder';
        setTempText(name);
        setDocumentTitle(name);
    }, [data.nameSignal]);

    function keydown(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
        }
        if (e.key === 'Enter' || e.key === 'Escape') {
            e.target.blur();
        }
    }

    function lostfocus() {
        // react state is async so i need... multiple layers of temporary text
        let reallyTempText = tempText;
        if (reallyTempText.trim() == '') {
            reallyTempText = 'Monumenta Builder';
        }
        setTempText(reallyTempText);
        setDocumentTitle(reallyTempText);
        // Writes the ref (bad-word filtered) and notifies the form one final
        // time. Reset the typing flag for the next edit session.
        typingSignalSent.current = false;
        data.setBuildName(reallyTempText);
    }

    function textchanged(e) {
        const { cleaned, found } = filterBadWords(e.target.value);
        if (found && data.onFiltered) data.onFiltered();
        setTempText(cleaned);
        // Save reads the name from the ref. Without this the form still
        // considers the build clean (and Save disabled) until the input
        // blurs - which a disabled Save button never does.
        if (data.setBuildName) {
            const notify = !typingSignalSent.current;
            data.setBuildName(cleaned, notify);
            typingSignalSent.current = true;
        }
    }

    return (
        <span className={styles.builderHeader}>
            <span className={styles.nameEditWrap}>
                <input
                    type="text"
                    value={tempText}
                    onChange={textchanged}
                    onKeyDown={keydown}
                    spellCheck="false"
                    maxLength={NAME_LIMIT}
                    className={styles.theTextbox}
                    onBlur={lostfocus}
                    aria-label="Build name"
                    placeholder="Monumenta Builder"
                />
                <span className={styles.nameCounter} aria-hidden="true">
                    {tempText.length}/{NAME_LIMIT}
                </span>
            </span>
        </span>
    );
}
