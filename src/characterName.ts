/**
 * A Unicode name as the Characters panel writes it: "LATIN SMALL LETTER SHARP S" becomes "Latin
 * small letter sharp s". A capital letter stays one ("Latin capital letter A"), as do codes and
 * CJK ("CJK unified ideograph-5B57"). Pure; `npm run test:ui` covers it.
 */
export function sentenceName(name: string): string {
  const capital = /\bCAPITAL\b/.test(name);
  const words = name.split(" ").map((w) => {
    if (w === "CJK") return w;
    const code = /^(.*-)([0-9A-F]{4,6})$/.exec(w);
    if (code) return code[1].toLowerCase() + code[2];
    return capital && w.length === 1 ? w : w.toLowerCase();
  });
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What goes in a stylesheet to draw a character: `content: "\00DF";`. */
export const cssContent = (cp: number) => `content: "\\${cp.toString(16).toUpperCase().padStart(4, "0")}";`;
