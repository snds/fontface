import { countText } from "./googleCatalog.ts";

/**
 * The toolbar's counts, in full words with every digit: the
 * place in view's families and styles, or a catalog's families and how many you have. Pure, so
 * `npm run test:ui` covers it. Always "en-US" digit grouping, as the rest of the app's counts.
 */

const digits = (n: number) => n.toLocaleString("en-US");
const counted = (n: number, one: string, many: string) => `${digits(n)} ${n === 1 ? one : many}`;

/** "2,514 families · 11,047 styles". */
export const libraryCountText = (families: number, styles: number) =>
  `${counted(families, "family", "families")} · ${counted(styles, "style", "styles")}`;

/** "2,514 families · 11,047 styles · 312 on", beside a place's name in the toolbar. `on` counts
 *  styles, as the sidebar's counts do. `single`: "Group styles into families" is off, so styles
 *  are what's listed. */
export const placeCountText = (families: number, styles: number, on: number, single = false) =>
  `${single ? counted(styles, "style", "styles") : libraryCountText(families, styles)} · ${digits(on)} on`;

/** "1,918 families · 14 downloaded", or "312 of 1,918 families · 14 downloaded" while the search,
 *  a filter or a category narrows the list. */
export const catalogCountText = (shown: number, total: number, downloaded: number) => `${countText(shown, total)} · ${digits(downloaded)} downloaded`;

/** "3 families on", or "1 of 3 families on" while the search narrows Adobe Fonts. */
export const adobeCountText = (shown: number, total: number) => `${countText(shown, total)} on`;
