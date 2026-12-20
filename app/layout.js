import { headers } from 'next/headers';
import './globals.css';
import { LanguageContextProvider } from './_src/components/languageContext';
import { LowResourceProvider } from './_src/components/lowResourceContext';
import { AnimationsProvider } from './_src/components/animationsContext';
import { HideLoreProvider } from './_src/components/items/hideLoreContext';
import { HideObtainmentProvider } from './_src/components/items/hideObtainmentContext';
import { HideSkinsProvider } from './_src/components/items/hideSkinsContext';
import { HideUnobtainableProvider } from './_src/components/items/hideUnobtainableContext';
import { HideNonGearProvider } from './_src/components/items/hideNonGearContext';
import { HideQuestItemsProvider } from './_src/components/items/hideQuestItemsContext';
import { LocationIdsProvider } from './_src/components/items/locationIdsContext';
import { CharmTradersProvider } from './_src/components/items/charmTradersContext';
import { MaxMasterworkProvider } from './_src/components/items/maxMasterworkContext';
import { CardItemsFirstProvider } from './_src/components/items/cardItemsFirstContext';
import { ItemHistoryProvider } from './_src/components/items/itemHistoryContext';
import { FavouritesEnabledProvider } from './_src/components/items/favouritesEnabledContext';
import { ItemFavouritesProvider } from './_src/components/items/itemFavouritesContext';
import { CloudSettingsProvider } from './_src/components/cloudSettingsContext';
import Header, { HeaderNav } from './_src/components/header';
import Footer from './_src/components/footer';
import SpookyCorners from './_src/components/spookyCorners';
import SpookyFooterArt from './_src/components/spookyFooterArt';
import SpookyThemeProvider from './_src/components/spookyThemeContext';
import SnowFall from './_src/components/snowFall';
import { getSpookyThemeState, isSnowThemeEnabled } from '../lib/sts-builds';
import NotificationsBar from './_src/components/notificationsBar';
import DevSiteBanner from './_src/components/devSiteBanner';
import SanctionBanner from './_src/components/sanctionBanner';
import SiteNav from './_src/components/headerTitle';
import SiteSpriteStyles from './_src/components/siteSpriteStyles';
import RouteLoadingBar from './_src/components/routeLoadingBar';
import PageMotion from './_src/components/pageMotion';
import PageTransition from './_src/components/pageTransition';
import CustomScrollbar from './_src/components/customScrollbar';
import { buildColorblindBootScript, buildLookBootScript } from './_src/utils/themeBoot';

// Runs before the first paint: mirrors the stored look (theme colours,
// rounded corners, glass scheme/flag/accent, blob layout, contrast, motion,
// font, colourblind filter) onto <html>/<body> so a page never flashes the
// default look before the header's effect hydrates. Generated from the same
// data the UI uses; defensive because localStorage can throw.
const LOOK_BOOT_SCRIPT = buildLookBootScript();
const COLORBLIND_BOOT_SCRIPT = buildColorblindBootScript();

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
            </head>
            <body>
                <svg
                    id="sts-cb-filter-svg"
                    width="0"
                    height="0"
                    style={{ position: 'absolute', display: 'none' }}
                    aria-hidden="true"
                    focusable="false"
                >
                    <filter id="sts-cb-filter">
                        <feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1 0" />
                    </filter>
                </svg>
                <script nonce={nonce} dangerouslySetInnerHTML={{ __html: COLORBLIND_BOOT_SCRIPT }} />
                <SiteSpriteStyles />
                <SpookyThemeProvider
                    enabled={spooky}
                    ending={spookyState.ending}
                    endedAt={spookyState.endedAt}
                    snow={snow}
                >
                    <div className="glass-backdrop" aria-hidden="true">
                        {Array.from({ length: 6 }, (_, index) => (
                            <span key={index} className="glass-blob" />
                        ))}
                    </div>
                    <SnowFall />
                    <SpookyCorners />
                    <div className="site-content" id="top">
                        <LowResourceProvider>
                            <AnimationsProvider>
                                <LanguageContextProvider>
                                    <HideLoreProvider>
                                        <HideObtainmentProvider>
                                            <HideUnobtainableProvider>
                                                <HideNonGearProvider>
                                                    <HideQuestItemsProvider>
                                                        <HideSkinsProvider>
                                                    <LocationIdsProvider>
                                                        <CharmTradersProvider>
                                                            <MaxMasterworkProvider>
                                                                <CardItemsFirstProvider>
                                                                    <ItemHistoryProvider>
                                                                        <FavouritesEnabledProvider>
                                                                            <ItemFavouritesProvider>
                                                                                <CloudSettingsProvider>
                                                                                <SiteNav
                                                                                    center={<HeaderNav />}
                                                                                    brand="Spare the Sympathy"
                                                                                    brandHref="https://sts.deepa.cat"
                                                                                >
                                                                                    <Header />
                                                                                </SiteNav>
                                                                                <RouteLoadingBar />
                                                                                <PageMotion />
                                                                                <NotificationsBar />
                                                                                <DevSiteBanner />
                                                                                <SanctionBanner />
                                                                                <div className="site-main">
                                                                                    <PageTransition>{children}</PageTransition>
                                                                                </div>
                                                                                <SpookyFooterArt />
                                                                                <Footer />
                                                                                </CloudSettingsProvider>
                                                                            </ItemFavouritesProvider>
                                                                        </FavouritesEnabledProvider>
                                                                    </ItemHistoryProvider>
                                                                </CardItemsFirstProvider>
                                                            </MaxMasterworkProvider>
                                                        </CharmTradersProvider>
                                                    </LocationIdsProvider>
                                                        </HideSkinsProvider>
                                                    </HideQuestItemsProvider>
                                                </HideNonGearProvider>
                                            </HideUnobtainableProvider>
                                        </HideObtainmentProvider>
                                    </HideLoreProvider>
                                </LanguageContextProvider>
                            </AnimationsProvider>
                        </LowResourceProvider>
                    </div>
                </SpookyThemeProvider>
                <CustomScrollbar />
            </body>
        </html>
    );
}
