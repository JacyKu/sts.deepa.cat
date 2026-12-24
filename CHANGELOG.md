## Spare the Sympathy - v2-dev.3

### Added

- **Optional cloud settings sync** - experimental, off-by-default sync for Discord accounts covering theme/appearance, seasonal effects, date format, accessibility, quick settings, hidden items, builder/item preferences, and cache toggles; turning it off removes the cloud copy. The Privacy Policy and Terms of Service were updated.
- **Build revision history** - browse, view, and restore older saved build revisions from the builder. Owners can make revision history public, and visitors can save public revisions as new builds without overwriting the original.
- **Poll pages** - polls now have individual shareable pages, with an overview list, open/closed sections, winners, and copy-link buttons.
- **Leaderboard ranking history and UUID search** - rank-change indicators on leaderboards and player boards, player search by Minecraft UUID with name resolution, and an optional setting to cache player leaderboard searches.
- **Runestone card changes** - dedicated changes page showing added, removed, and changed cards with side-by-side diffs and change badges.
- **Custom item editor** - separate create/edit pages with draft autosave, texture selection and preview, stat search and reordering, and stat sets.
- **Recently deleted** - unified page for restoring deleted builds, decks, and custom items within the 30-day window.
- **Item card colours** - custom item card background and border colours in Settings.
- **Item visibility preferences** - Hide unobtainable, Hide non-gear, and Hide quest items are now saved preferences available from Settings and the item browser.
- **Floating builder stat cards** - experimental desktop-only dock that keeps the full stat cards visible over the bottom of the window when the normal row is out of view.

### Changed

- **Site-wide UI refresh** - consistent shared buttons, inputs, cards, badges, tabs, tables, pagination, dropdowns, and modals across the site, including refreshed build cards, header menus, settings/account sections, and the bot invite dialog.
- **Navigation** - Public Items and Public builds labels, active-page highlighting, grouped quick settings (Account, Display, Features, Site), and My Pages tabs for builds, decks, items, favourites, and recently deleted content.
- **Builder** - collapsible sections for potions, multipliers, skills, spec skills, stat cards, and stat toggles/class calculations; refreshed action/status layout and tooltips; pointer-based drag-and-drop with auto-scroll for skills and abilities.
- **Items and filters** - "Add filter" buttons, refreshed item cards and custom item actions, persistent item visibility toggles, and faster filtering and history loading.
- **Runestones and decks** - refreshed card interactions, filters, copy counts, reset confirmation, dropdown styling, and flat pool cards; deck validation moved above the action buttons.
- **Changes pages** - refreshed side-by-side diff views and styling for API, class, and Runestone changes.
- **Settings and appearance** - rounded corners enabled by default, restyled dropdowns, full theme/glass/accessibility look applied before first paint, and polished animations and controls.
- **Loading and performance** - item, builder, skill/CZ, sprite, and Runestone data are loaded and cached more efficiently; shared session state and deferred footer controls reduce initial page cost.
- **Animations** - global page-motion and loading-skeleton animations, plus tab-switch transitions that slide content below the header/tab bar while headers and buttons update separately.

### Fixed

- **Theme flash** - theme, glass backdrop, and accessibility appearance apply before first paint instead of waiting for hydration.
- **Language menu** - the language selector opens upward when needed so it stays on screen.
- **Builder skill dragging** - dragging skills and abilities works with mouse, touch, and pen and places them in the dropped position.
- **Deck builder** - deck name edits no longer lag behind typing.
- **Deck embeds** - mana costs display as readable letter badges.
- **Navigation highlighting** - only the selected page is highlighted on shared public database routes.

### Removed

- **Experimental builder layout** - removed the experimental builder layout toggle and split-column layout.
- **Build list** - removed the Items page build list panel, per-item add buttons, quick-settings toggle, and custom item "Add to build" action.
- **Stat sets item lookup** - removed the item database lookup from the stat sets dialog.
- **Old changes shortcuts** - removed legacy changes links from the Items page.
- **Live notification stream** - removed the SSE notification stream in favor of page-load fetching.

# Spare the Sympathy - v1.6.1

Please report issues or feature requests on [Github](https://github.com/JacyKu/sts.deepa.cat/issues).

## Changelog

### Fixed

- **Runestone deck cards** - Artifact cards use the artifact header style regardless of tier, and deck card counts include Boss cards as elite cards.
- **Deck builder filters** - Boss and Elite cards are no longer hidden by the old selection limits, and the tier filter resets after adding a Boss.
- **Deck embeds** - removed the duplicate card count label from deck preview embeds.

# Spare the Sympathy - v1.6.0

Please report issues or feature requests on [Github](https://github.com/JacyKu/sts.deepa.cat/issues).

## Changelog

### Added

- **Runestone deck builder** - build decks with up to 45 cards, boss and copy validation, a mana curve, keyword tooltips, and `/runestonebag import [...]` import/export.
- **Saved decks** - save decks to your account or anonymously, with revisions, share links, preview embeds, a My Decks page, and 30-day restore for deleted decks.

### Changed

- **Runestones navigation** - the deck builder and My Decks are available from the Runestones menu.

## Spare the Sympathy Discord bot

### Added

- **Runestone commands** - `/card` looks up cards, while `/save`, `/deck`, and `/decode` archive, search, and decode decks and import strings.
