import Link from 'next/link';
import pkg from '../../../package.json';
import { Muted, Page, Title } from './ui';
import styles from '../styles/About.module.css';

function AboutLink({ href, external = false, children }) {
    if (external) {
        return (
            <a className={styles.inlineLink} href={href} target="_blank" rel="noopener noreferrer">
                {children}
            </a>
        );
    }
    return (
        <Link className={styles.inlineLink} href={href}>
            {children}
        </Link>
    );
}

export default function AboutPage() {
    return (
        <Page className={styles.container}>
            <Title className={styles.title}>About</Title>
            <Muted className={styles.lead}>
                Spare the Sympathy is a free, community-made companion site for Monumenta.
            </Muted>

            <section className={styles.section}>
                <h2 className={styles.heading}>What is Spare the Sympathy?</h2>
                <Muted as="p" className={styles.paragraph}>
                    Spare the Sympathy brings Monumenta tools together in one place: a build planner, item browser,
                    public build database, Runestone card and deck tools, leaderboards, polls and more. Optional
                    Minecraft mod and Discord bot companions connect the site with the game and with chat.
                </Muted>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>What you can do</h2>
                <ul className={styles.list}>
                    <li>
                        <strong>Plan builds</strong> in the{' '}
                        <AboutLink href="/builder">build planner</AboutLink>, compare gear and share your setup with a
                        link.
                    </li>
                    <li>
                        <strong>Browse the community</strong> in the{' '}
                        <AboutLink href="/database">public build database</AboutLink> and other public collections.
                    </li>
                    <li>
                        <strong>Look up items</strong> and their stats or history in the{' '}
                        <AboutLink href="/items">item browser</AboutLink>.
                    </li>
                    <li>
                        <strong>Explore Runestones</strong> with the{' '}
                        <AboutLink href="/runestones">card browser</AboutLink>,{' '}
                        <AboutLink href="/runestones/builder">deck builder</AboutLink>, owned cards and public decks.
                    </li>
                    <li>
                        <strong>Check rankings and vote</strong> on the{' '}
                        <AboutLink href="/leaderboards">leaderboards</AboutLink> and{' '}
                        <AboutLink href="/polls">polls</AboutLink>.
                    </li>
                    <li>
                        <strong>Connect in game and chat</strong> with the{' '}
                        <AboutLink href="https://www.curseforge.com/minecraft/mc-mods/spare-the-sympathy" external>
                            STS Minecraft mod
                        </AboutLink>{' '}
                        and Discord bot. The mod can save armoury builds, upload custom items and upload Runestone Codex
                        decks and owned cards to your linked account.
                    </li>
                </ul>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>Accounts and privacy</h2>
                <Muted as="p" className={styles.paragraph}>
                    Signing in uses Discord. The site stores the information needed to run your account alongside the
                    builds, custom items, decks, owned cards, settings and other content you create. Optional cloud
                    settings sync is off by default, and public profiles only show the sections you choose to make
                    public.
                </Muted>
                <Muted as="p" className={styles.paragraph}>
                    From your account page you can export your data, sign out of all sessions, or delete your account.
                    Deleted accounts enter a 30-day restore window and are then permanently removed; builds and decks
                    that remain are made anonymous. See the{' '}
                    <AboutLink href="/privacy">Privacy Policy</AboutLink> and{' '}
                    <AboutLink href="/terms">Terms of Service</AboutLink> for full details.
                </Muted>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>Support</h2>
                <Muted as="p" className={styles.paragraph}>
                    Spare the Sympathy is run in spare time with no ads. If the site or its tools have saved you some
                    time, you can support maintenance and future development on{' '}
                    <AboutLink href="https://ko-fi.com/jkitter" external>
                        Ko-fi
                    </AboutLink>
                    . The best free ways to help are reporting bugs, sharing builds and
                    contributing on{' '}
                    <AboutLink href="https://github.com/JacyKu/sts.deepa.cat" external>
                        GitHub
                    </AboutLink>
                    .
                </Muted>
                <div className={styles.actions}>
                    <a
                        className={styles.action}
                        href="https://ko-fi.com/jkitter"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Support on Ko-fi
                    </a>
                    <a
                        className={`${styles.action} ${styles.actionSecondary}`}
                        href="https://github.com/JacyKu/sts.deepa.cat"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        View on GitHub
                    </a>
                    <Link className={`${styles.action} ${styles.actionSecondary}`} href="/changelog">
                        Changelog
                    </Link>
                </div>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>Tech stack and version</h2>
                <Muted as="p" className={styles.paragraph}>
                    The current site version is <strong>v{pkg.sts_version}</strong>. The site is open source under the
                    GPL-3.0 license.
                </Muted>
                <ul className={styles.list}>
                    <li>
                        <strong>Frontend</strong>: Next.js 16 (App Router), React 19, CSS Modules and Tailwind CSS 4.
                    </li>
                    <li>
                        <strong>Backend and data</strong>: Node.js 26, SQLite with better-sqlite3, and Cloudflare for
                        CDN caching and R2 backups.
                    </li>
                    <li>
                        <strong>Integrations</strong>: Discord OAuth and bot, and the Spare the Sympathy Fabric mod for
                        Minecraft 1.20.4.
                    </li>
                </ul>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>Credits and attribution</h2>
                <ul className={styles.list}>
                    <li>
                        Spare the Sympathy is forked by <strong>jkitter</strong> from the original project, developed by{' '}
                        <strong>Albin</strong>, <strong>FlamingoBike</strong> and <strong>Alecaboo</strong>. Thanks to
                        Deepacat and all contributors, testers and translators.
                    </li>
                    <li>Spooky Month art by Scarlet &lt;3 (catgirlscarlet).</li>
                    <li>
                        Monumenta item data, sprites and Runestone art belong to Team Monumenta and the Monumenta
                        resource pack team.
                    </li>
                    <li>
                        Spare the Sympathy is not affiliated with Team Monumenta, Mojang, or Microsoft.
                    </li>
                </ul>
            </section>

            <section className={styles.section}>
                <h2 className={styles.heading}>Also see</h2>
                <ul className={styles.list}>
                    <li>
                        <AboutLink href="https://odetomisery.vercel.app/" external>
                            Oh the Misery (old)
                        </AboutLink>{' '}
                        by Albin et al.
                    </li>
                    <li>
                        <AboutLink href="https://tovle.net" external>
                            Tovle
                        </AboutLink>{' '}
                        by Carlo
                    </li>
                    <li>
                        <AboutLink href="https://lofy.fly.dev/market" external>
                            Lofy Market
                        </AboutLink>{' '}
                        by Carlo
                    </li>
                </ul>
            </section>
        </Page>
    );
}
