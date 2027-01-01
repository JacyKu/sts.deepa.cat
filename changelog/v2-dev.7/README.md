---
version: 2-dev.7
date: 2026-12-28
from: e06cd292
to: 646abb01
status: unreleased
---

# Spare the Sympathy - v2-dev.7

## Added

- **Public profiles** - optional public user profiles with collapsible overviews, featured and favourite builds, display names/nicknames, a public card option, Minecraft profile visibility, join dates, role badges, and staff-granted Special and Contributor badges. Profile settings have their own page, and profile leaderboards can be searched and sorted.
- **Account controls** - sign out of all sessions, export your account data as JSON, and delete your account with a 30-day restore window at `/account/restore`. Deleted accounts are hidden from public listings and purged after the restore window.
- **Runestone card art and decks** - moderators can upload alternative normal or full-card Runestone art; the art picker beside cards in the browser and deck builder remembers each card's chosen style in saved decks and settings. Owned-card filters, a public deck database, and My Pages filters for decks and owned cards are now available.
- **Mana type filters** - filter Runestone cards by mana type, including Nihilo, on the cards page and in the deck builder.
- **Automatic performance mode** - the site can automatically use low-resource mode on slower devices or when a page is struggling, including before first paint. Low-resource mode hides heavy backdrops and effects, disables extra motion, and uses lighter scrolling. A setting lets you turn automatic detection off and control Hide Textures manually.
- **Build revision history** - browse, view, and restore older saved build revisions from the builder. Owners can make revision history public, and visitors can save public revisions as new builds without overwriting the original.
- **Custom item editor** - separate create/edit pages with draft autosave, texture selection and preview, stat search and reordering, and stat sets.
- **Runestone card changes** - dedicated changes page showing added, removed, and changed cards with side-by-side diffs and change badges.
- **Optional cloud settings sync** - experimental, off-by-default sync for Discord accounts covering theme/appearance, seasonal effects, date format, accessibility, quick settings, hidden items, builder/item preferences, and cache toggles; turning it off removes the cloud copy. The Privacy Policy and Terms of Service were updated.
- **Leaderboard ranking history and UUID search** - rank-change indicators on leaderboards and player boards, player search by Minecraft UUID with name resolution, and an optional setting to cache player leaderboard searches.
- **Runestone Codex uploads** - the Minecraft mod adds buttons to the Runestone Codex: Deck Overview can upload the open deck to My Decks, and Card Storage can update your owned cards on STS.
- **Customizable site embeds** - page embed titles and descriptions can be edited from the site, and profile embeds include avatars and static item rendering.
- **Recently deleted** - unified page for restoring deleted builds, decks, and custom items within the 30-day window.
- **Poll pages** - polls now have individual shareable pages, with an overview list, open/closed sections, winners, and copy-link buttons.
- **Item visibility preferences** - Hide unobtainable, Hide non-gear, and Hide quest items are now saved preferences available from Settings and the item browser.
- **Item card colours** - custom item card background and border colours in Settings.
- **Floating builder stat cards** - experimental desktop-only dock that keeps the full stat cards visible over the bottom of the window when the normal row is out of view.
- **Builder spell stats and Depth abilities** - Spell Power and Total Spell Damage are shown for Mage and Depths/Celestial Zenith builds, Cooldown Multiplier is available in both Magic and Misc, and Depths/Celestial Zenith wand Spell Power is scaled to 35% before multiplication. Aspect abilities are available in both regions, Celestial Gift and Prismatic abilities are available in Celestial Zenith for all classes, and only one Aspect passive can be enabled at a time.
- **Skill picker overlays** - new overlays for the mod's skill picker, along with updated textures and spritesheet support.
- **About page** - a dedicated About page covering what the site offers, accounts and privacy, support, credits, tech stack and version, and links to related community projects.
- **Lofy Market item links** - item cards link to matching Lofy Market tag searches to help find relevant shops.

## Changed

- **Site-wide UI refresh** - consistent shared buttons, inputs, cards, badges, tabs, tables, pagination, dropdowns, and modals across the site, including refreshed build cards, header menus, settings/account sections, and the bot invite dialog.
- **Navigation** - Public Items and Public builds labels, active-page highlighting, grouped quick settings (Account, Display, Features, Site) with Site settings restored, a My Pages group for personal pages and tabs for builds, decks, items, favourites, and recently deleted content, split content and account header menus, Account settings and My Profile headings, and a new marker on My Profile.
- **Builder** - collapsible sections for potions, multipliers, skills, spec skills, stat cards, and stat toggles/class calculations; refreshed action/status layout and tooltips; pointer-based drag-and-drop with auto-scroll for skills and abilities.
- **Items and filters** - "Add filter" buttons, refreshed item cards and custom item actions, persistent item visibility toggles, and faster filtering and history loading.
- **Runestones and decks** - refreshed card interactions, filters, copy counts, reset confirmation, dropdown styling, and flat pool cards; deck validation moved above the action buttons; card grids lazy-load for faster pages, cards resize more cleanly, and deck cards have a hover details outline; owned-card filters, a public deck database, and My Pages filters are available.
- **Changes pages** - refreshed side-by-side diff views and styling for API, class, and Runestone changes.
- **Settings and appearance** - rounded corners enabled by default, restyled dropdowns, full theme/glass/accessibility look applied before first paint, and polished animations and controls.
- **Loading and performance** - item, builder, skill/CZ, sprite, and Runestone data are loaded and cached more efficiently; shared session state and deferred footer controls reduce initial page cost; page loading and caching were improved, large pages keep their enter animation, custom items show loading skeletons, and the spritesheet version is checked once per page load instead of repeatedly. Item-data bootstrap fetches are no longer repeated on item, builder, and build pages, profiles avoid duplicate sprite preloads, the changes page no longer prefetches item data it does not use, and the Runestone card back and seahorse emoji use optimized WebP assets.
- **Animations** - global page-motion and loading-skeleton animations, plus tab-switch transitions that slide content below the header/tab bar while headers and buttons update separately.
- **Discord bot** - reworked build, deck, and Runestone card commands and views, with clearer responses and deck saving restricted to the user who ran the command.
- **Profile display** - profile dropdowns match the site style, wrapped stat card text is left-aligned, and profile dates follow the site date setting.

## Fixed

- **Security hardening** - protected moderators and the site owner from sanctions by non-server moderators, limited request body sizes across API routes, bound account-recovery sessions to the current session version, removed Discord account IDs from public payloads, cleaned up remaining account-linked data when deleted accounts are purged, bounded ZIP inflation during item texture uploads, reduced link-status information, hid custom items owned by soft-deleted accounts, and hardened the Discord bot against mentions, raw error leakage, unbounded autocomplete caching, and sharing private decks by ID.
- **Theme flash** - theme, glass backdrop, and accessibility appearance apply before first paint instead of waiting for hydration.
- **Language menu** - the language selector opens upward when needed so it stays on screen.
- **Builder skill dragging** - dragging skills and abilities works with mouse, touch, and pen and places them in the dropped position.
- **Deck builder** - deck name edits no longer lag behind typing.
- **Deck embeds** - mana costs display as readable letter badges.
- **Navigation highlighting** - only the selected page is highlighted on shared public database routes.
- **Builder** - Sturdy infusion is restricted to shields, the Runestone corruption warning stays above deck actions, and First Strike projectile scaling is corrected.
- **Tooltips** - tooltips stay inside the viewport.
- **Profiles and leaderboards** - profile build cards and avatars preload faster, build-card authors link to profiles, leaderboard player names link to profiles, and the player linking panel was removed from leaderboard player pages.
- **Account and FAQ controls** - the claim button now matches input height and the item card colour pickers no longer have a border or shadow.
- **Changes pages** - changes tabs stay visible during page transitions.
- **Deck and profile details** - profile display names save visibly, and account and settings tabs use client navigation.

## Removed

- **Experimental builder layout** - removed the experimental builder layout toggle and split-column layout.
- **Build list** - removed the Items page build list panel, per-item add buttons, quick-settings toggle, and custom item "Add to build" action.
- **Stat sets item lookup** - removed the item database lookup from the stat sets dialog.
- **Old changes shortcuts** - removed legacy changes links from the Items page.
- **Live notification stream** - removed the SSE notification stream in favor of page-load fetching.
