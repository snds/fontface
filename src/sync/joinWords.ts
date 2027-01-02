import type { FolderContents } from "./api";

/** What the window says when this computer joins others that already sync. Pure, so it's tested. */

/** "Work MacBook", or "Work MacBook and 2 more". */
export const computerNames = (names: readonly string[]): string =>
  names.length > 1 ? `${names[0]} and ${(names.length - 1).toLocaleString()} more` : (names[0] ?? "");

/** What joining does, before it happens. */
export function joinFacts({ computers, settingsFrom }: FolderContents, computer: string): { tags: string; fonts: string; settings: string | null } {
  const all = computers.length > 1;
  return {
    tags: `Tags and families from ${all ? `all your ${computer}s` : `both ${computer}s`} are combined.`,
    fonts: `Fonts on at ${all ? `any ${computer} turn on at all of them` : `either ${computer} turn on at both`}, if the file is there.`,
    // With nobody's settings there to choose, this computer's are the ones shared.
    settings: settingsFrom ? null : `This ${computer}'s settings are shared from now on. You can turn that off later.`,
  };
}
