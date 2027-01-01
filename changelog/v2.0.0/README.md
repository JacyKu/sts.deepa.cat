---
version: 2.0.0
date: 2027-01-01
from: ea880832
to: 18fb178e
status: Released
---

# Spare the Sympathy - v2.0.0

## Added

- **Public profiles** - optional profiles with display names, nicknames, pronouns, avatars, badges, and visibility controls.
- **Profile customisation** - featured and favourite builds, public decks and items, searchable leaderboards, and a dedicated settings page.
- **Account controls** - sign out of all sessions, export account data, and delete accounts with a 30-day restore window.
- **Recently deleted** - restore deleted builds, decks, and custom items within the 30-day window.
- **Runestone card art** - moderators can upload alternative art and import texture packs with custom card positions.
- **Runestone art picker** - choose card art in the browser and deck builder, with choices remembered.
- **Owned cards and decks** - track and filter owned cards, browse public decks, and use My Decks and My Pages tabs.
- **Mana type filters** - filter by mana type, including Nihilo, on the cards page and deck builder.
- **Runestone card changes** - view added, removed, and changed cards with side-by-side diffs.
- **Builder spell stats** - Spell Power and Total Spell Damage for Mage and Depth builds, plus Cooldown Multiplier in Magic and Misc.
- **Depth wand scaling** - wand Spell Power is scaled to 35% before multiplication in Depth regions.
- **Depth abilities** - Aspect across all class trees, plus Prismatic, Celestial Gift, and Event abilities in Celestial Zenith.
- **Ability list controls** - show or hide class trees and shared groups, and select abilities that share a trigger.
- **Build revisions** - browse, view, restore, and optionally publish older build versions.
- **Custom item editor** - dedicated create and edit pages with draft autosave, texture selection, and previews.
- **Cloud settings sync** - optional, off-by-default preference sync across Discord accounts.
- **Leaderboard tools** - ranking history, UUID player search, and optional search caching.
- **Poll pages** - shareable pages with overview, open/closed sections, winners, and copy-link buttons.
- **Item display preferences** - saved visibility toggles and custom item card colours.
- **Floating builder stat dock** - optional desktop dock that keeps stat cards visible.
- **About page** - site information, privacy, support, credits, and tech stack and version details.
- **Lofy Market item links** - item cards link to tag-only Lofy Market searches.
- **Source code dialog** - footer GitHub button links to the website, bot, and mod repositories.

## Changed

- **Site UI refresh** - refreshed shared controls, layout, header, footer, menus, and page styling.
- **Navigation** - grouped header menus, a My Pages group, Account settings and My Profile names, and restored Site settings.
- **Quick settings** - grouped Account, Display, Features, and Site settings.
- **Appearance** - rounded corners by default, updated background gradient, and pre-paint theme, glass, and accessibility styling.
- **Motion** - added a route loading bar, global page and dropdown animations, and tab content slides.
- **Builder layout** - collapsible sections, refreshed actions, status layout, infusion controls, tooltips, and stat toggles.
- **Builder dragging** - pointer-based drag-and-drop with auto-scroll for skills and abilities.
- **Depth builder** - faster Celestial Zenith rendering and dragging, with the specialization picker hidden in Depth regions.
- **Items UI** - refreshed item cards, custom item actions, and Add filter buttons.
- **Item filtering** - faster filtering and history loading with persistent visibility toggles.
- **Runestone routes** - moved Runestones and the deck builder under `/runestones`.
- **Runestone browsing** - refreshed card interactions, filters, copy counts, reset confirmation, and dropdown styling.
- **Runestone cards** - lazy-loaded card grids, better resizing, and hover detail outlines.
- **Deck builder** - improved filters and deck validation moved above action buttons.
- **Changes pages** - refreshed side-by-side diffs and styling for API, class, and Runestone changes.
- **Data loading** - cached and deduplicated item, builder, skill, CZ, sprite, Runestone, and session data.
- **Page loading** - deferred footer controls, fewer duplicate bootstrap requests, and improved Cloudflare caching.
- **Loading polish** - custom item skeletons, large-page enter animations, and one spritesheet check per load.
- **Optimized assets** - WebP Runestone card back and seahorse emoji.
- **Automatic performance mode** - detects low-end devices and struggling pages before first paint.
- **Low-resource mode** - hides heavy backdrops and effects, disables extra motion, and adds an Auto-detect performance setting.
- **Profile display** - site-style dropdowns, linked build authors, left-aligned stat cards, and site-format dates.
- **Leaderboard links** - player names link to public profiles.

## Fixed

- **Legacy build imports** - old builder, query-string, and short links import again.
- **Theme and menus** - prevented theme flash, opened the language menu upward when needed, and kept tooltips inside the viewport.
- **Builder fixes** - fixed skill dragging and placement, deck name lag, Sturdy infusion restrictions, First Strike scaling, and corruption warning placement.
- **Site UI fixes** - fixed navigation highlighting, deck embed mana badges, claim button height, and item card colour picker styling.
- **Leaderboard players** - removed the player linking panel.
- **Moderation and requests** - tightened moderator permissions, request body sizes, and ZIP upload limits.
- **Account and public data** - secured recovery sessions, removed public Discord IDs, and cleaned up deleted account data and items.
- **Bot safety** - hardened mentions, error output, autocomplete caching, and private deck sharing.
- **Depth region links** - region mode persists in saved and shared build links.

## Removed

- **2Deem** - removed the 2Deem feature.
- **Legacy builder and Items UI** - removed the experimental builder layout, build list, per-item add buttons, and Add to build action.
- **Legacy tools and shortcuts** - removed stat sets item lookup, old changes shortcuts, and the live notification stream.
