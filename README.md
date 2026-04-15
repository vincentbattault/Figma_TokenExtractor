# Token Extractor

> Export all Figma Variables of a design system to a single structured JSON file — ready for AI-assisted coding.

## What it does

Token Extractor reads every Variable in your Figma file (across all collections and modes) and exports a tree-shaped JSON designed for injection into AI coding tools (Claude, Cursor, etc.). Supports multibrand setups, light/dark modes, aliases, and all four variable types (color, number, string, boolean).

## Install (from Figma Community)

Coming soon. For now, install from source:

1. Clone this repo
2. `npm install && npm run build`
3. In Figma desktop: **Plugins → Development → Import plugin from manifest…** → select `manifest.json`

## Usage

1. Run **Plugins → Token Extractor**
2. Click **Export all** (or pick specific collections)
3. **Copy** to clipboard or **Download** the `.json`
4. Paste into your Claude/Cursor prompt as context

## Output format

```json
{
  "metadata": { "exportedAt": "...", "version": "1.0.0", "generator": "Token Extractor" },
  "tokens": [
    {
      "name": "Colors",
      "type": "group",
      "children": [
        {
          "name": "bg-primary",
          "type": "token",
          "path": "Colors/bg-primary",
          "modes": {
            "Primitives": {
              "light": { "hex": "#FFFFFF", "primitiveName": "Base/white" },
              "dark":  { "hex": "#0A0A0A", "primitiveName": "Base/black" }
            }
          }
        }
      ]
    }
  ]
}
```

## Privacy

The plugin runs 100% offline (`networkAccess: none`). No data leaves your file.

## License

MIT © 2026 Vincent Battault

## TODO before publishing to Figma Community

- [ ] Replace `assets/icon.png` with real 128×128 icon
- [ ] Replace `assets/cover.png` with real 1920×960 cover
- [ ] Record a short demo GIF and embed in this README
- [ ] Obtain final plugin `id` from Figma Community on first publish, update `manifest.json`
