import { useEffect, useState } from "react";
import { toast } from "@unicron/ui/sonner";
import { Button } from "@unicron/ui/button";
import { api } from "@/api";
import { cssContent, sentenceName } from "@/characterName";
import { codeLabel, type CharacterMatch } from "@/characterSearch";
import { copyCharacter, glyphBox, type CharacterMetrics } from "@/components/CharacterGrid";
import type { VariationAt } from "@/axisField";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

/** The box the character is drawn in, and the biggest it's drawn. */
const BOX = 220;
const BIGGEST = 160;

/** Names asked for so far: they never change. */
const names = new Map<number, string | null>();

/** The character's Unicode name; null when it has none, undefined while it's asked for. */
function useCharacterName(cp: number): string | null | undefined {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (names.has(cp)) return;
    let live = true;
    api
      .characterName(cp)
      .catch(() => null)
      .then((name) => {
        names.set(cp, name);
        if (live) redraw((n) => n + 1);
      });
    return () => {
      live = false;
    };
  }, [cp]);
  return names.get(cp);
}

async function copyContent(cp: number) {
  const text = cssContent(cp);
  if (await copyText(text)) toast.success("Copied as CSS", { description: text });
  else toast.error("Couldn't copy the CSS");
}

/** The Characters tab's panel: one character, big, with its name, its code, and what to copy. */
export function CharacterDetails({
  character,
  metrics,
  fontFamily,
  face,
  variation,
  ready,
}: {
  character: CharacterMatch;
  metrics: CharacterMetrics;
  fontFamily: string;
  face: string;
  variation: VariationAt;
  ready: boolean;
}) {
  const { cp, name: glyph } = character;
  const name = useCharacterName(cp);
  const box = glyphBox(metrics, BOX, BIGGEST, 20);
  return (
    <div className="flex flex-col gap-4 p-4">
      <div
        aria-hidden
        data-face={face}
        className={cn("overflow-hidden rounded-xl bg-surface-sunken text-center whitespace-nowrap transition-opacity", !ready && "preview-loading")}
        style={{ height: BOX, fontFamily, fontVariationSettings: variation(box.size), fontSize: box.size, lineHeight: `${box.lineHeight}px` }}
      >
        {String.fromCodePoint(cp)}
      </div>
      <div className="flex flex-col gap-1">
        {/* An icon font's characters have no name but the font's own. */}
        <h2 className="selectable min-h-5 text-base leading-5 font-semibold break-words">{name ? sentenceName(name) : name === null ? glyph || "No name" : ""}</h2>
        <p className="selectable font-mono text-xs leading-5 break-all text-text-secondary">{[codeLabel(cp), glyph].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="grid gap-1.5">
        <Button size="sm" onClick={() => void copyCharacter(cp, glyph)}>
          Copy Character
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void copyContent(cp)}>
          Copy as CSS
        </Button>
      </div>
    </div>
  );
}
