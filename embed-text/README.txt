Embed image text reference files

These files list the editable text used by the generated embed images:

- pages.json
  Each normal page entry has the text for a page embed card:
  eyebrow, title, description, plus the site-wide footer defaults.
  Entries are keyed by the same page keys used in the local debug filenames.

- cards.json
  Text and labels for content embeds: build cards, skill/infusion sets,
  Runestone decks, custom items, profiles and polls. Dynamic values such as
  names, stats, card counts, player names and poll options come from live data;
  change the labels/fallbacks here if you want different wording.

These files are stored under apps/sts/embed-text/ and are wired into the live app
for page metadata and generated embed labels. Local debug artifacts remain in
apps/sts/og-debug/ (ignored by git).
