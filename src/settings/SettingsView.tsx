import { useEffect, useRef, useState } from "react";
import { dragRegion, useTitleBar } from "@/components/TitleBar";
import { Button } from "@unicron/ui/button";
import { Spinner } from "@unicron/ui/spinner";
import { keyHandled } from "@/tips";
import { SECTION_LIST, SettingGroup, SettingRow, type RowDef, type SectionDef, type SectionId } from "./parts";
import { useSections, type SectionProps } from "./sections";
import { SETTINGS_SEARCH_ID, SettingsNav } from "./SettingsNav";
import { useSettings } from "./useSettings";

const TEXT_INPUTS = new Set(["text", "search", "number", "email", "url", "tel", "password"]);

interface Props extends SectionProps {
  section: SectionId;
  onSection: (id: SectionId) => void;
  onClose: () => void;
}

/** Every term must appear in the row's label, description, extra words or section name. */
function search(sections: SectionDef[], query: string): { section: SectionDef; rows: RowDef[] }[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return sections
    .map((section) => ({
      section,
      rows: section.groups
        .flatMap((g) => g.rows)
        .filter((row) => {
          const text = `${row.label} ${row.description} ${row.keywords ?? ""} ${section.label}`.toLowerCase();
          return terms.every((t) => text.includes(t));
        }),
    }))
    .filter((r) => r.rows.length > 0);
}

/**
 * Settings, inside the main window: it covers the library while open (the library stays as it
 * was underneath). The sidebar becomes the list of sections; the main column shows one
 * section, or search results from all of them. Changes save as they're made.
 *
 * Keys: Esc goes back to the library. In the search field, Esc first clears the search; in any
 * other text box, Esc first leaves the box (which saves it), empty or not. Dialogs and menus on
 * top handle their own Esc.
 */
export function SettingsScreen({ section, onSection, onClose, ...props }: Props) {
  const { settings, error, reload } = useSettings();
  const titleBar = useTitleBar();
  const sections = useSections(props);
  const [query, setQuery] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const searching = query.trim().length > 0;
  const current = sections?.find((s) => s.id === section) ?? sections?.[0];
  const meta = SECTION_LIST.find((s) => s.id === section) ?? SECTION_LIST[0];
  const results = sections && searching ? search(sections, query.trim()) : [];
  const title = searching ? "Search results" : meta.label;
  const found = results.reduce((sum, r) => sum + r.rows.length, 0);

  // Start in the search field: type to find a setting, or Tab on to the rest.
  useEffect(() => searchBox.current?.focus(), []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [section, searching]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      // Something inside already handled Esc. Except a disabled button that stays focusable
      // (Base UI's focusableWhenDisabled): it blocks every key but Tab, and that isn't handling Esc.
      // Nor is a tooltip closing on it (tips.ts): one Esc closes the tooltip and Settings.
      if (keyHandled(e) && !target?.matches('[aria-disabled="true"]')) return;
      if (target?.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      // The search field clears its own text first (its onKeyDown); once it's empty, Esc goes back.
      if (target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type) && target.id !== SETTINGS_SEARCH_ID) {
        target.blur();
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const go = (id: SectionId) => {
    setQuery("");
    onSection(id);
  };

  return (
    <div className="absolute inset-0 grid grid-cols-[240px_1fr]">
      <SettingsNav current={section} query={query} onQuery={setQuery} searchRef={searchBox} onSection={go} onBack={onClose} />
      <main aria-label="Settings" className="flex min-h-0 min-w-0 flex-col border-l bg-pane">
        {/* Where you are. The page's own title, below, is its heading. */}
        <header className="flex h-12 shrink-0 items-center border-b px-4 select-none" {...dragRegion(titleBar)}>
          <div className="flex min-w-0 items-center gap-3 text-base">
            <span className="shrink-0 font-medium text-text-secondary">Settings</span>
            <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
            <span className="min-w-0 fade-truncate font-semibold">{title}</span>
          </div>
        </header>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto fade-y">
          <div className="mx-auto flex w-full max-w-[680px] flex-col gap-7 px-6 pt-10 pb-14">
            <div className="flex flex-col gap-1 px-1">
              <h1 className="text-xl leading-7 font-semibold">{title}</h1>
              {!searching && current?.intro && <p className="type-ui text-text-secondary">{current.intro}</p>}
            </div>
            {!sections || !current ? (
              <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-muted-foreground">
                {error ? (
                  <>
                    <p>Couldn't load the settings. {error}</p>
                    <Button size="sm" variant="outline" onClick={reload}>
                      Try again
                    </Button>
                  </>
                ) : (
                  <p className="flex items-center gap-2">
                    <Spinner aria-hidden className="size-4.5" />
                    Loading…
                  </p>
                )}
              </div>
            ) : searching ? (
              results.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted-foreground">No settings match “{query.trim()}”</p>
              ) : (
                results.map(({ section: s, rows }) => (
                  <SettingGroup key={s.id} id={`search-${s.id}`} title={s.label}>
                    {rows.map((row) => (
                      <SettingRow key={row.id} row={row} />
                    ))}
                  </SettingGroup>
                ))
              )
            ) : (
              <>
                {current.groups.map((group) => (
                  <SettingGroup key={group.id} id={group.id} title={group.title} action={group.action} footer={group.footer}>
                    {group.rows.map((row) => (
                      <SettingRow key={row.id} row={row} />
                    ))}
                  </SettingGroup>
                ))}
              </>
            )}
          </div>
        </div>
        {/* Screen readers hear how many settings a search found. */}
        <p role="status" className="sr-only">
          {searching && settings ? (found === 1 ? "1 setting found" : `${found} settings found`) : ""}
        </p>
      </main>
    </div>
  );
}
