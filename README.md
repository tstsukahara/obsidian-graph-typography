# Graph Typography

Customize the font, size, and color of node labels in Obsidian’s global and local graphs. Both views use the same settings.

## Manual installation

Requires Obsidian 1.15.1 or later on desktop.

1. Run `npm ci` and `npm run build`.
2. Copy `main.js`, `manifest.json`, and `styles.css` into `.obsidian/plugins/graph-typography/` in your vault.
3. Enable **Graph Typography** in **Settings → Community plugins**.

## Usage

Open **Settings → Graph Typography → Font families**. Search for installed fonts and add them in the order you want to use them. Drag the handles to change priority, or focus a selected row and press Alt+Up or Alt+Down. Remove all selected fonts to restore Obsidian’s default.

Labels use the first available font in the list that contains each character. Obsidian’s normal font choices follow your list as fallbacks. Changes apply to open graphs.

You can also set a size between 8 and 72 px or enable a custom text color. Clear the size field or turn off the color toggle to restore the corresponding default.

The font picker uses the Local Font Access API in Obsidian’s desktop app to list installed fonts. Obsidian may ask permission to access font names. Graph Typography uses Obsidian’s internal graph renderer. Changes to that renderer in future Obsidian versions may require a plugin update.
