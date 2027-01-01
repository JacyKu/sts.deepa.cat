---
version: 1.3.0
date: 2026-12-28
from: ea880832
to: 18fb178e
status: unreleased
---

# Spare the Sympathy Discord Bot - v1.3.0

## Added

- **Runestone deck commands** - `/deck save`, `/deck browse`, `/deck send`, and `/deck decode` save, browse, share, and decode Runestone decks, with Boss card validation and a save button on decoded lists.
- **Runestone card rendering** - `/card <name_or_id>` renders a card like the site, with buttons for its alternate art.
- **Private build browsing** - `/build search` pages private results with buttons to post builds publicly, `/build browse` opens a private interactive viewer with class, spec, region, and sort filters, and `/build mine` lists your saved builds privately.

## Changed

- **Grouped build commands** - build commands moved under `/build`, with `/build send <public/own> <build>` for posting links and an optional `own` option on `/build convert <link> [own]`.
- **Command embeds and controls** - refreshed responses, buttons, and autocomplete across build, deck, and Runestone card commands.

## Fixed

- **Invoker-only deck saving** - `/deck save` and its response are private to the user who ran the command.
- **Bot safety** - hardened mentions, error output, autocomplete caching, and private deck sharing.
