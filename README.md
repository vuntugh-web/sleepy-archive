# sleepy archive

A theme picker for the Sleepy Preset Regex designs in SillyTavern.

## Install

In SillyTavern, open **Extensions → Install Extension** and paste:

```
https://github.com/vuntugh-web/sleepy-archive
```

Refresh SillyTavern. Open **Extensions** and find the **sleepy archive — выбор оформления чата** button. Press it to open the theme library.

## Features

- Opens a dedicated modal menu from the Extensions panel.
- Selects one of the included Regex appearance packs.
- Clearly marks the active appearance.
- Lets you toggle individual Regex scripts or enable/disable the entire active pack.
- Saves the selected pack and script states through SillyTavern's Regex settings.
- Keeps Regex scripts outside this collection untouched.
- Retries mounting the menu if SillyTavern's Extensions settings panel is created after the extension starts.

## Included designs

See `catalog.json` for the complete list. To add a design, place its exported Regex JSON file in `data/` and add an entry to the catalog with a unique ID and file path.
