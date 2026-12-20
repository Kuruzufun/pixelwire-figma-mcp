export const DEFAULT_FONT: FontName = { family: "Inter", style: "Regular" };

const loaded = new Set<string>();
const keyOf = (f: FontName) => `${f.family}::${f.style}`;

/** Load a font, explaining which styles exist when the requested one does not. */
export async function loadFont(font: FontName): Promise<FontName> {
  const key = keyOf(font);
  if (loaded.has(key)) return font;
  try {
    await figma.loadFontAsync(font);
    loaded.add(key);
    return font;
  } catch {
    const all = await figma.listAvailableFontsAsync();
    const styles = all.filter((f) => f.fontName.family === font.family).map((f) => f.fontName.style);
    throw new Error(
      styles.length
        ? `Font style "${font.style}" not found for "${font.family}". Available: ${styles.join(", ")}`
        : `Font family "${font.family}" is not available in this Figma`
    );
  }
}

/** Anything with editable characters: a TEXT node or a FigJam text sublayer. */
export type TextLike = TextNode | TextSublayerNode;

/** Every font currently used by the text must be loaded before it can change. */
export async function loadFontsOf(text: TextLike): Promise<void> {
  const fonts =
    text.characters.length > 0
      ? text.getRangeAllFontNames(0, text.characters.length)
      : typeof text.fontName === "symbol"
        ? []
        : [text.fontName];
  for (const f of fonts) await loadFont(f);
}
