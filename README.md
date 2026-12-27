# sleepy archive

A small, local library of ready-made Regex Script designs for SillyTavern.

## Install

In SillyTavern, open **Extensions → Install Extension** and paste:

```
https://github.com/vuntugh-web/sleepy-archive
```

Then restart or refresh SillyTavern.

## What it does

- Imports the included Regex Script packs into SillyTavern's built-in Regex extension.
- Adds a compact, lilac-themed control panel under Extensions.
- Lets you enable or disable every script individually, or toggle a whole pack.
- Saves changes through SillyTavern's Regex script storage and refreshes the current chat.
- Keeps existing Regex scripts and user edits intact; it only adds scripts whose IDs are not already present.

## Adding another design

1. Put the exported Regex JSON file in `data/`.
2. Add an entry to `catalog.json` with a unique `id`, a display `name`, a short `description`, and the file path.
3. Keep the Regex Script IDs stable between updates.

The source JSON is stored unchanged. The extension does not rewrite the actual find/replace expressions or their HTML/CSS designs.

## Notes

The extension uses SillyTavern's built-in Regex storage and preset-independent global scripts. It does not require a separate server or external account.
