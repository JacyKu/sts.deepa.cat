import { headers } from 'next/headers';
import './globals.css';
import { LanguageContextProvider } from './_src/components/languageContext';
import { LowResourceProvider } from './_src/components/lowResourceContext';
import { AnimationsProvider } from './_src/components/animationsContext';
import { HideLoreProvider } from './_src/components/items/hideLoreContext';
import { HideObtainmentProvider } from './_src/components/items/hideObtainmentContext';
import { HideSkinsProvider } from './_src/components/items/hideSkinsContext';
import { LocationIdsProvider } from './_src/components/items/locationIdsContext';
import { CharmTradersProvider } from './_src/components/items/charmTradersContext';
import { MaxMasterworkProvider } from './_src/components/items/maxMasterworkContext';
import { BuildListProvider } from './_src/components/items/buildListContext';
import { BuildListEnabledProvider } from './_src/components/items/buildListEnabledContext';
import { BuilderLayoutProvider } from './_src/components/builderLayoutContext';
import { CardItemsFirstProvider } from './_src/components/items/cardItemsFirstContext';
import { ItemHistoryProvider } from './_src/components/items/itemHistoryContext';
import { FavouritesEnabledProvider } from './_src/components/items/favouritesEnabledContext';
import { ItemFavouritesProvider } from './_src/components/items/itemFavouritesContext';
import Header, { HeaderNav } from './_src/components/header';
import Footer from './_src/components/footer';
import SpookyArt from './_src/components/spookyArt';
import SpookyCorners from './_src/components/spookyCorners';
import SpookyThemeProvider from './_src/components/spookyThemeContext';
import SnowFall from './_src/components/snowFall';
import { getSpookyThemeState, isSnowThemeEnabled } from '../lib/sts-builds';
import NotificationsBar from './_src/components/notificationsBar';
import DevSiteBanner from './_src/components/devSiteBanner';
import SanctionBanner from './_src/components/sanctionBanner';
import SiteNav from './_src/components/headerTitle';

// Runs before the first paint: mirrors the stored look (theme colours, round
// corners, contrast, motion, font) onto <html> so a page never flashes the
// default theme before the header's effect hydrates. Tiny and defensive -
// localStorage can throw (private mode), in which case the CSS default wins.
const LOOK_BOOT_SCRIPT = `
(function () {
    try {
        var root = document.documentElement;
        var stored = localStorage.getItem('theme');
        var theme = stored;
        if (stored === 'round') {
            theme = 'dark';
            root.setAttribute('data-round', 'true');
        }
        if (!theme) {
            theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
        root.setAttribute('data-theme', theme);
        if (localStorage.getItem('roundStyle') === '1') root.setAttribute('data-round', 'true');
        var radius = parseInt(localStorage.getItem('roundRadius'), 10);
        if (isFinite(radius)) root.style.setProperty('--round-radius', Math.max(0, Math.min(24, radius)) + 'px');
        if (localStorage.getItem('contrast') === '1') root.setAttribute('data-contrast', 'high');
        if (localStorage.getItem('reduceMotion') === '1') root.setAttribute('data-motion', 'off');
        var font = localStorage.getItem('font');
        if (font && ['ubuntu', 'dyslexia', 'minecraft', 'default', 'mono'].indexOf(font) !== -1) {
            root.setAttribute('data-font', font);
        }
    } catch (e) {}
})();
`;

export const metadata = {
    title: {
        default: 'Spare the Sympathy',
        template: '%s - Spare the Sympathy',
    },
    description: 'Monumenta item lookup, build maker and public build database',
    // Same env var that pins the Discord OAuth redirect URI: set
    // STS_PUBLIC_BASE_URL per environment (see .env.example) so absolute
    // metadata URLs (OG/Twitter cards) point at the right host everywhere.
    metadataBase: new URL(process.env.STS_PUBLIC_BASE_URL || 'https://sts.deepa.cat'),
    icons: { icon: '/favicon/favicon.ico' },
    openGraph: {
        siteName: 'Spare the Sympathy',
        type: 'website',
        title: 'Spare the Sympathy',
        description: 'Monumenta item lookup, build maker and public build database',
        images: [{ url: '/favicon/favicon.png' }],
    },
    twitter: {
        card: 'summary',
        title: 'Spare the Sympathy',
        description: 'Monumenta item lookup, build maker and public build database',
        images: ['/favicon/favicon.png'],
    },
};

export default async function StsLayout({ children }) {
    const headersList = await headers();
    const host = headersList.get('host') || '';
    const base = host ? '' : '';
    // Per-request CSP nonce (set by proxy.js) for the inline boot script.
    const nonce = headersList.get('x-nonce') || undefined;
    // Spooky Month decorations (moderation -> Theme): when off, every piece
    // of artwork below reverts to the plain site. Switching it off keeps the
    // art up during a one-day farewell, during which visitors are offered the
    // "End Halloween?" explosion; after that both the art and the prompt are
    // gone for good.
    const spookyState = getSpookyThemeState();
    const spooky = spookyState.active;
    const snow = isSnowThemeEnabled();

    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                <script nonce={nonce} dangerouslySetInnerHTML={{ __html: LOOK_BOOT_SCRIPT }} />
                <script
                    nonce={nonce}
                    dangerouslySetInnerHTML={{
                        // The site-wide snow switch doubles as a default: when a
                        // moderator changes it, every browser follows the new
                        // value (off turns snow off for everyone, on turns it
                        // on). Visitors can still override it in Settings after
                        // that; the stored switch value makes the reset happen
                        // exactly once per change.
                        __html: `try{var c='${snow ? '1' : '0'}';if(localStorage.getItem('sts.snowGlobal')!==c){localStorage.setItem('sts.snowGlobal',c);localStorage.setItem('sts.snowEffects',c==='1'?'true':'false')}}catch(e){}`,
                    }}
                />
                <script
                    nonce={nonce}
                    dangerouslySetInnerHTML={{
                        // Same idea for the Halloween theme: when the theme
                        // turns on (or the farewell expires) every browser
                        // follows it, but a visitor can still opt back in
                        // afterwards. The hidden attribute is applied here so
                        // the art never flashes before the provider hydrates.
                        __html: `try{var sc='${spooky ? '1' : '0'}';if(localStorage.getItem('sts.spookyGlobal')!==sc){localStorage.setItem('sts.spookyGlobal',sc);localStorage.setItem('sts.spookyDecorations',sc==='1'?'true':'false')}if(localStorage.getItem('sts.spookyDecorations')!=='true')document.documentElement.setAttribute('data-spooky-hidden','1')}catch(e){}`,
                    }}
                />
                {spookyState.endedAt && (
                    // A browser that already confirmed this farewell event
                    // hides the artwork before the first paint (the provider
                    // removes the attribute once the event is no longer live).
                    <script
                        nonce={nonce}
                        dangerouslySetInnerHTML={{
                            __html: `try{if(localStorage.getItem('sts.spookyEndedAt')==='${spookyState.endedAt}')document.documentElement.setAttribute('data-spooky-ended','1')}catch(e){}`,
                        }}
                    />
                )}
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link
                    href="https://fonts.googleapis.com/css2?family=Ubuntu:wght@300;400;500;700&family=Ubuntu+Mono:wght@400;700&display=swap"
                    rel="stylesheet"
                />
            </head>
            <body>
                <link rel="stylesheet" href={base + '/spritesheets/_minecraft.css'} />
                <link rel="stylesheet" href={base + '/spritesheets/_itemsheet.css'} />
                <link rel="stylesheet" href={base + '/spritesheets/_charmsheet.css'} />
                <SpookyThemeProvider
                    enabled={spooky}
                    ending={spookyState.ending}
                    endedAt={spookyState.endedAt}
                    snow={snow}
                >
                    <SnowFall />
                    <SpookyCorners />
                    <div className="site-content" id="top">
                        <LowResourceProvider>
                            <AnimationsProvider>
                                <LanguageContextProvider>
                                    <HideLoreProvider>
                                        <HideObtainmentProvider>
                                            <HideSkinsProvider>
                                                <LocationIdsProvider>
                                                    <CharmTradersProvider>
                                                        <MaxMasterworkProvider>
                                                            <BuildListProvider>
                                                                <BuildListEnabledProvider>
                                                                    <BuilderLayoutProvider>
                                                                        <CardItemsFirstProvider>
                                                                            <ItemHistoryProvider>
                                                                                <FavouritesEnabledProvider>
                                                                                    <ItemFavouritesProvider>
                                                                                        <SiteNav
                                                                                            center={<HeaderNav />}
                                                                                            brand="Spare the Sympathy"
                                                                                            brandHref="https://sts.deepa.cat"
                                                                                        >
                                                                                            <Header />
                                                                                        </SiteNav>
                                                                                        <NotificationsBar />
                                                                                        <DevSiteBanner />
                                                                                        <SanctionBanner />
                                                                                        <div className="site-main">
                                                                                            {children}
                                                                                        </div>
                                                                                        {spooky && (
                                                                                            <div
                                                                                                className="spooky-footer-art"
                                                                                                aria-hidden="true"
                                                                                            >
                                                                                                <SpookyArt
                                                                                                    name="spooky_assets_0001"
                                                                                                    width={128}
                                                                                                />
                                                                                            </div>
                                                                                        )}
                                                                                        <Footer />
                                                                                    </ItemFavouritesProvider>
                                                                                </FavouritesEnabledProvider>
                                                                            </ItemHistoryProvider>
                                                                        </CardItemsFirstProvider>
                                                                    </BuilderLayoutProvider>
                                                                </BuildListEnabledProvider>
                                                            </BuildListProvider>
                                                        </MaxMasterworkProvider>
                                                    </CharmTradersProvider>
                                                </LocationIdsProvider>
                                            </HideSkinsProvider>
                                        </HideObtainmentProvider>
                                    </HideLoreProvider>
                                </LanguageContextProvider>
                            </AnimationsProvider>
                        </LowResourceProvider>
                    </div>
                </SpookyThemeProvider>
            </body>
        </html>
    );
}
