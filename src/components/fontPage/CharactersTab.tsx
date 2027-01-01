import { useMemo, useState } from "react";
import type { CharacterBlock, FontSummary } from "@/api";
import type { VariationAt } from "@/axisField";
import { blockCount, openNewlyPicked, remember, startingBlocks, uniqueBlocks, type BlockInfo } from "@/charBlocks";
import { blockMemory, setBlockMemory, setClosedGroups, useBlockStore } from "@/charBlocksStore";
import { faceName, useFontFace } from "@/fontLoader";
import { Icon } from "@unicron/ui/icon";
import { Input } from "@unicron/ui/input";
import { findCharacters, parseCharacterQuery, type CharacterMatch } from "@/characterSearch";
import { CharacterGrid, type CharactersState } from "@/components/CharacterGrid";
import { BlockSelect } from "./BlockSelect";
import { CharacterDetails } from "./CharacterDetails";

interface Props {
  font: FontSummary;
  characters: CharactersState;
  /** The Axes tab's values for each text size (optical size may follow it). */
  variation: VariationAt;
  /** Whether the panel about one character shows. */
  details: boolean;
  query: string;
  onQuery: (q: string) => void;
}

const NO_BLOCKS: CharacterBlock[] = [];

/** The character the panel shows: the one picked while this style has it (and a search still
 *  finds it), else a search's first, else "A" if it's among those showing, else the first of them. */
function shownCharacter(blocks: CharacterBlock[], showing: CharacterBlock[], picked: number | null, query: string): CharacterMatch | null {
  const one = (cp: number, among = blocks) => findCharacters(among, [cp]).found[0];
  if (query.trim()) {
    const { found } = findCharacters(blocks, parseCharacterQuery(query));
    if (found.length) return found.find((c) => c.cp === picked) ?? found[0];
  }
  return (picked !== null && one(picked)) || one(0x41, showing) || (showing.length ? one(showing[0].runs[0][0]) : one(0x41)) || null;
}

/** Every real character of the chosen style, in the Unicode blocks picked, with a search, beside
 *  a panel about the one picked. */
export function CharactersTab({ font, characters, variation, details, query, onQuery }: Props) {
  // The chosen style: its file loads ahead of others waiting.
  const state = useFontFace(font, true);
  const pageFace = faceName(font);
  const data = characters.status === "ready" ? characters.data : null;
  const blocks = useMemo(() => (data ? uniqueBlocks(data.blocks) : NO_BLOCKS), [data]);
  const infos = useMemo<BlockInfo[]>(() => blocks.map((b) => ({ name: b.name, count: blockCount(b) })), [blocks]);
  const { closed } = useBlockStore();

  // The blocks picked for this style. A style starts with what the app remembers (charBlocks.ts);
  // a choice here is remembered for the next.
  const [choice, setChoice] = useState(() => ({ infos, picked: startingBlocks(infos, blockMemory()) }));
  let picked = choice.picked;
  if (choice.infos !== infos) {
    picked = startingBlocks(infos, blockMemory());
    setChoice({ infos, picked });
  }
  const onPick = (next: string[], all: boolean) => {
    setChoice({ infos, picked: next });
    setBlockMemory(remember(blockMemory(), infos, next, all));
    setClosedGroups(openNewlyPicked(closed, picked, next));
  };

  // What the panel shows: the last cell pressed or moved to, in any style that has it.
  const [selected, setSelected] = useState<number | null>(null);
  const shown = useMemo(
    () => shownCharacter(blocks, blocks.length > 1 ? blocks.filter((b) => picked.includes(b.name)) : blocks, selected, query),
    [blocks, picked, selected, query],
  );
  const searching = query.trim() !== "";
  const drawable = state === "loading" || state === "ready";
  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 overflow-y-auto fade-y">
        <div className="flex flex-col gap-4 px-5 pt-4 pb-8">
          <div className="flex flex-wrap items-center gap-2">
            {/* A search looks in every block, so the picker rests while one shows its results. */}
            {infos.length > 1 && drawable && <BlockSelect blocks={infos} picked={picked} onPick={onPick} disabled={searching} />}
            <div className="relative w-60 max-w-full">
              <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-2.5 z-10 -translate-y-1/2 text-text-label" />
              <Input
                type="search"
                placeholder="Find a character or U+ code"
                aria-label="Find a character. Type it, or its code, such as U+00DF"
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Esc clears the search first; once it's empty, Esc leaves the field, then goes back.
                  if (e.key === "Escape" && query) {
                    e.preventDefault();
                    onQuery("");
                  }
                }}
                className="pl-8"
              />
            </div>
          </div>
          <CharacterGrid
            state={characters}
            fontFamily={`"${pageFace}"`}
            face={pageFace}
            variation={variation}
            fontState={state}
            query={query}
            blocks={blocks}
            picked={picked}
            selected={details ? shown?.cp : undefined}
            onSelect={setSelected}
          />
        </div>
      </div>
      {details && data && shown && drawable && (
        <section aria-label="Character details" className="w-75 shrink-0 overflow-y-auto fade-y border-l @max-[720px]/fontpage:hidden">
          <CharacterDetails character={shown} metrics={data} fontFamily={`"${pageFace}"`} face={pageFace} variation={variation} ready={state === "ready"} />
        </section>
      )}
    </div>
  );
}
