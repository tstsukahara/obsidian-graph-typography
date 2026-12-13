# Graph Typography

Customize the font, size, and color of node labels in Obsidian’s global and local graphs. Both graphs share the same settings.

![Graph Typography demo. The font picker adds Georgia, and the graph redraws its labels at 28 px.](images/graph-typography-demo.gif)

## Use Graph Typography

1. Open **Settings → Graph Typography → Font families**.
2. Search for installed fonts and select the ones you want. New selections go to the end of the list.
3. Drag the handles to change priority. With a selected row focused, you can also press Alt+Up or Alt+Down.

For each character, the graph uses the first available font in your list that can display it, followed by Obsidian’s default fonts. Remove all selected fonts to restore the default. In **Settings → Graph Typography**, you can also set a size from 8 to 72 px or choose a text color. Clear the size field or turn off the custom color to restore that setting.

## Manual installation

Requires Obsidian 1.15.1 or later on desktop or mobile.

1. Download `main.js`, `manifest.json`, and `styles.css` from the [GitHub Releases page](https://github.com/tstsukahara/obsidian-graph-typography/releases).
2. Copy the three files into `.obsidian/plugins/graph-typography/` in your vault.
3. Enable **Graph Typography** in **Settings → Community plugins**.

## Compatibility and privacy

The font picker asks Obsidian for the fonts installed on your device when that feature is available. Obsidian may prompt you to allow that access. On mobile, or when the font list is unavailable, enter a font name manually. The font must be available to Obsidian on that device. The plugin stores your selected font names, size, and color in the plugin settings for your vault. It makes no network requests.

Graph Typography uses Obsidian’s internal graph renderer. An Obsidian update may require a corresponding plugin update.

## Build from source

Run `npm ci` and `npm run build`. The build checks the TypeScript types and generates `main.js` in the repository root.

## License

[MIT](LICENSE)
