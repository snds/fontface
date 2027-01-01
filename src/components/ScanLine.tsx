import type { ScanProgress } from "@/api";
import { Button } from "@unicron/ui/button";
import { Progress } from "@unicron/ui/progress";

/**
 * One line over the list while a folder is read: how far along it is, and Stop. Its fonts arrive
 * in the list meanwhile (`usable`: some are there). App's live region reads the progress out.
 */
export function ScanLine({ name, scan, usable, onStop }: { name: string; scan: ScanProgress; usable: boolean; onStop: () => void }) {
  const reading = scan.phase === "reading" && scan.found > 0;
  const words = [
    reading
      ? `${scan.done.toLocaleString()} of ${scan.found.toLocaleString()} files`
      : scan.found > 0
        ? `${scan.found.toLocaleString()} files found so far`
        : "Looking for font files…",
    scan.cloud > 0 && `${scan.cloud.toLocaleString()} online-only, so ${scan.cloud === 1 ? "it downloads" : "they download"} first`,
    usable && "you can start using these now",
  ];
  return (
    <div className="type-ui flex h-11 shrink-0 items-center gap-3 border-b pr-3 pl-4">
      <span className="max-w-64 shrink-0 fade-truncate">Reading {name}</span>
      <Progress aria-label={`Reading ${name}`} tone="primary" value={reading ? scan.done : null} max={Math.max(scan.found, 1)} className="w-55 min-w-24 shrink" />
      <span className="type-caption min-w-0 flex-1 fade-truncate text-text-label tabular-nums">{words.filter(Boolean).join(" · ")}</span>
      <Button size="sm" variant="ghost" aria-label={`Stop reading ${name}`} onClick={onStop}>
        Stop
      </Button>
    </div>
  );
}
