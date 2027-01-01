/** The names of the sync apps' own folders in macOS's cloud storage folder. */
const CLOUD: [RegExp, string][] = [
  [/^.*\/Library\/Mobile Documents\/com~apple~CloudDocs/, "iCloud Drive"],
  [/^.*\/Library\/CloudStorage\/GoogleDrive-[^/]+/, "Google Drive"],
  [/^.*\/Library\/CloudStorage\/Dropbox[^/]*/, "Dropbox"],
  [/^.*\/Library\/CloudStorage\/OneDrive[^/]*/, "OneDrive"],
  [/^.*\/Library\/CloudStorage\/Box[^/]*/, "Box"],
];

/**
 * Where sync's files are, in words: "iCloud Drive › Fontface Sync" for a folder in a cloud drive
 * (whose real path means little), the path itself anywhere else. `folder` is the one you chose;
 * Fontface's is inside it.
 */
export function folderWords(folder: string): string {
  const chosen = folder.replace(/[\\/]+$/, "");
  const sep = chosen.includes("\\") ? "\\" : "/";
  for (const [root, name] of CLOUD) {
    const m = root.exec(chosen);
    if (m) return [name, ...chosen.slice(m[0].length).split("/").filter(Boolean), "Fontface Sync"].join(" › ");
  }
  return `${chosen}${sep}Fontface Sync`;
}
