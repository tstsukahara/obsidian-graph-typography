# Graph Typography

Customize the font, size, and color of node labels in Obsidian’s global and local graphs. Both views use the same settings.

## Manual installation

Requires Obsidian 1.15.1 or later on desktop.

1. Run `npm ci` and `npm run build`.
2. Copy `main.js`, `manifest.json`, and `styles.css` into `.obsidian/plugins/graph-typography/` in your vault.
3. Enable **Graph Typography** in **Settings → Community plugins**.

## Usage

Open **Settings → Graph Typography** and choose an installed font from the searchable font picker. Set a size between 8 and 72 px, or enable a custom text color and choose a color. Use the reset button next to the font picker, clear the size field, or turn off the color toggle to restore each item to Obsidian’s default.

Changes apply to open graphs. Obsidian still controls how labels scale and fade when you zoom. If the selected font is missing or cannot display a character, the label uses a fallback font.

The font picker uses the Local Font Access API in Obsidian’s desktop app to list installed fonts. Obsidian may ask permission to access font names. Graph Typography uses Obsidian’s internal graph renderer. Changes to that renderer in future Obsidian versions may require a plugin update.
