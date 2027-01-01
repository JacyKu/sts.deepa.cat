---
version: 1.0.0
date: 2027-01-01
from: ea880832
to: 18fb178e
status: Released
---

# Spare the Sympathy Mod - v1.0.0

## Added

- **Runestone Codex uploads** - upload your open Deck Overview to My Decks or update your owned cards from Card Storage with buttons on the Codex screen.
- **Skill picker overlays** - load a build ID or link on the Class Selection GUI to highlight needed skills, specialization, and enhancements, with configurable colors, border-only styling, and positions.
- **Texture dump uploads** - dump and upload item textures and spritesheets to STS from the mod as a moderator.

## Fixed

- **Armoury overlay performance** - loadout data is parsed on demand, page detection is cached, and button refresh state is reused instead of scanning every tick or frame.
- **Skill picker performance** - cached render data and batched highlight/text draws replace per-frame slot scanning and repeated draw-call flushes.
- **Viewed-player scanning** - `/ps`, `/pa`, and `/vc` GUI scans are throttled and button updates are cached.
- **Skill picker spec page** - the specialization slot is no longer highlighted while choosing a specialization.