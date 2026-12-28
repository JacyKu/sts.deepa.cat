'use client';

import React from 'react';
import { useServerInsertedHTML } from 'next/navigation';

// Inject the pre-paint look/theme boot scripts during server rendering only.
// Returning them from a normal layout component would put <script> tags into
// the client RSC payload (which React warns about and never executes).
export default function LayoutBootScripts({
    nonce,
    performanceScript,
    lookScript,
    colorblindScript,
    snow,
    spooky,
}) {
    const snowScript = `try{var c='${snow ? '1' : '0'}';if(localStorage.getItem('sts.snowGlobal')!==c){localStorage.setItem('sts.snowGlobal',c);localStorage.setItem('sts.snowEffects',c==='1'?'true':'false')}}catch(e){}`;
    const spookyScript = `try{var sc='${spooky ? '1' : '0'}';if(localStorage.getItem('sts.spookyGlobal')!==sc){localStorage.setItem('sts.spookyGlobal',sc);localStorage.setItem('sts.spookyDecorations',sc==='1'?'true':'false')}if(localStorage.getItem('sts.spookyDecorations')!=='true')document.documentElement.setAttribute('data-spooky-hidden','1')}catch(e){}`;
    useServerInsertedHTML(() => (
        <>
            {performanceScript ? (
                <script nonce={nonce} dangerouslySetInnerHTML={{ __html: performanceScript }} />
            ) : null}
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: lookScript }} />
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: snowScript }} />
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: spookyScript }} />
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: colorblindScript }} />
        </>
    ));
    return null;
}
