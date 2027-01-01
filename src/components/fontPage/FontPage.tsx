import { useEffect, useMemo, useRef, useState } from "react";
import type { ActivationMode, FontPageTab } from "@/api";
import type { Face, Family } from "@/library";
import type { FontPageEntry, PagePatch } from "@/nav";
import { usePreviewProfile } from "@/previewProfiles";
import { Button } from "@unicron/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Icon } from "@unicron/ui/icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@unicron/ui/tabs";
import { useFontCharacters } from "@/components/CharacterGrid";
import { BarStart, dragRegion, IS_MAC, useTitleBar } from "@/components/TitleBar";
import { FontActionItems } from "@/components/FontActions";
import { toggleDetails, useDetailsShown } from "@/detailsPanel";
import { PageDetails } from "@/components/FamilyDetails";
import { pageTarget } from "@/fontActions";
import type { Locations } from "@/tags/locations";
import { openMenuFromKeyboard } from "@/tags/menus";
import { useTagIndex } from "@/tags/model";
import { variationAt } from "@/axisField";
import type { CssStyle } from "@/cssExport";
import { featureSlack, pageFeatureValues, setToggle, type Toggles } from "@/openType";
import { featureSettings } from "@/previewStyle";
import { MAX_SIZE } from "@/previewSize";
import { shortcutAria } from "@/tips";
import { usePreviewStyle } from "@/components/PreviewStyle";
import { AxesTab } from "./AxesTab";
import { CharactersTab } from "./CharactersTab";
import { InfoTab } from "./InfoTab";
import { OpenTypeTab } from "./OpenTypeTab";
import { BACK_SHORTCUT, BackButton, FontPageHeader } from "./PageHeader";
import { copyCss, factsOf, useFontDetail, useFontFacts } from "./parts";
import { SpecimenTab } from "./SpecimenTab";

/**
 * A tab's panel, which scrolls. The scroller is a Tab stop, so it can be scrolled from the
 * keyboard; its focus ring sits just inside its edge. It's inside Unicron's panel rather than that
 * panel itself: a closing panel waits for its own animations to end, and the soft edges are an
 * animation that follows the scroll and never does.
 */
function ScrollPanel({ value, children }: { value: FontPageTab; children: React.ReactNode }) {
  return (
    <TabsContent value={value} tabIndex={-1} className="flex min-h-0">
      <div tabIndex={0} role="group" aria-label={TAB_LABELS[value]} className="min-w-0 flex-1 overflow-y-auto fade-y focus-visible:-outline-offset-2">
        {children}
      </div>
    </TabsContent>
  );
}

/** The tabs with a big sample, and so the preview bar: each one's first size in px. */
export const FONT_PAGE_SIZES = { opentype: 48, axes: MAX_SIZE };
export type SizedTab = keyof typeof FONT_PAGE_SIZES;

/** The tab showing, if it's one of those (Axes shows only for a variable style). */
export function sizedTab(family: Family | undefined, { tab, styleKey }: FontPageEntry): SizedTab | null {
  if (!family) return null;
  if (tab === "opentype") return tab;
  return tab === "axes" && family.faces.find((f) => f.key === styleKey)?.primary.variable ? tab : null;
}

interface Props {
  page: FontPageEntry;
  /** The whole family (filters don't apply here), or undefined once it has left the library. */
  family: Family | undefined;
  /** What Back returns to, in words ("All Fonts", a folder, a tag). */
  placeName: string;
  previewText: string;
  /** The OpenType and Axes tabs' sample sizes, and the preview bar that changes each. */
  sizes: Record<SizedTab, number>;
  barFor: (tab: SizedTab) => React.ReactNode;
  /** Files with an on/off request in progress. */
  busy: Set<string>;
  locations: Locations;
  onBack: () => void;
  onChange: (patch: PagePatch) => void;
  onActivate: (ids: number[], active: boolean, scope?: ActivationMode | null) => void;
  onReveal: (fontId: number) => void;
  /** "Show in Finder", or the other system's words. */
  revealLabel: string;
  /** Says something to screen readers. */
  onAnnounce: (text: string) => void;
  /** Bumped by Cmd+T (or the Font menu's Tags…) to open the header's Tags popover. */
  tagsAsk?: number;
}

/**
 * A family's page, opened over the library list (double-click or Return on a row). It always
 * shows the whole family. The chosen style and tab live in the page's stack entry (nav.ts);
 * axis values, the OpenType switches, the text's language and the character search live here,
 * and stay while the page is open.
 */
export function FontPage(props: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const gone = !props.family;
  // Focus starts on the heading when the page opens (and if its font leaves the library while
  // it's open, on the message that says so).
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [gone]);
  if (!props.family) return <GonePage placeName={props.placeName} onBack={props.onBack} headingRef={headingRef} />;
  return <FamilyPage {...props} family={props.family} headingRef={headingRef} />;
}

function GonePage({ placeName, onBack, headingRef }: { placeName: string; onBack: () => void; headingRef: React.Ref<HTMLHeadingElement> }) {
  const titleBar = useTitleBar();
  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 select-none" {...dragRegion(titleBar)}>
        <BarStart />
        <BackButton placeName={placeName} onBack={onBack} />
        <h1 ref={headingRef} tabIndex={-1} className="truncate text-base font-semibold outline-none">
          Font not found
        </h1>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <Icon name="font--off" size={40} className="text-muted-foreground" />
        <p className="text-sm font-medium">This font isn't in your library anymore.</p>
        <p className="max-w-sm text-sm text-muted-foreground">Its file may have been moved or deleted, or its folder removed from the library.</p>
        {/* Its words are its name, so it has no tooltip; its shortcut is on aria-keyshortcuts. */}
        <Button variant="outline" onClick={onBack} aria-keyshortcuts={shortcutAria(BACK_SHORTCUT, IS_MAC)}>
          <Icon name="arrow--left" size={16} />
          Back to {placeName}
        </Button>
      </div>
    </>
  );
}

/** No axes set: every axis at its default (one object, so what's worked out from it is kept). */
const NO_VALUES: Record<string, number> = {};

const TAB_LABELS: Record<FontPageTab, string> = { specimen: "Specimen", characters: "Characters", opentype: "OpenType", axes: "Axes", info: "Info" };

/** Cmd+I (Show Info) opens Info: on its tab's aria-keyshortcuts. */
const INFO_SHORTCUT = "Mod+I";

function FamilyPage({ page, family, placeName, previewText, sizes, barFor, busy, locations, onBack, onChange, onActivate, onReveal, revealLabel, onAnnounce, tagsAsk, headingRef }: Props & { family: Family; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const face: Face =
    family.faces.find((f) => f.key === page.styleKey) ?? family.faces.find((f) => f.key === page.faceKey) ?? family.representative;
  const font = face.primary;
  // Axes show only for a variable style; another style shows Specimen instead (the saved tab stays).
  const tabs: FontPageTab[] = font.variable ? ["specimen", "characters", "opentype", "axes", "info"] : ["specimen", "characters", "opentype", "info"];
  const tab = tabs.includes(page.tab) ? page.tab : "specimen";

  const detail = useFontDetail(font.id);
  const characters = useFontCharacters(font.id, tab === "characters" || tab === "info");
  // What the file says beyond the list (features, named styles, embedding, languages), read
  // once a tab shows it; never for an online-only or Creative Cloud file.
  // Asked again (quietly) when the style is turned on or off, for "Last turned on".
  const facts = useFontFacts(font.id, tab === "opentype" || tab === "axes" || tab === "info", `${font.activated}:${font.osActive}`);
  const { profile } = usePreviewProfile(font);
  const [query, setQuery] = useState("");
  // Characters has a panel about one character; the other tabs share one about the family.
  const place = tab === "characters" ? "characters" : "page";
  const detailsShown = useDetailsShown(place);
  const styles = `${family.faces.length.toLocaleString()} ${family.faces.length === 1 ? "style" : "styles"}`;
  const total = tab === "characters" && characters.status === "ready" ? characters.data.total : null;
  const headerFacts = [
    styles,
    total === null ? font.variable && "variable" : `${total.toLocaleString()} ${total === 1 ? "character" : "characters"}`,
    locations.sourceOf(font),
  ]
    .filter(Boolean)
    .join(" · ");
  // Axis values belong to one style: another style starts at its defaults. Optical size follows
  // each preview's text size unless it's set here (axisField.ts), so each preview gets the
  // font-variation-settings for its own size.
  const [axes, setAxes] = useState<{ fontId: number; values: Record<string, number> }>({ fontId: font.id, values: NO_VALUES });
  const values = axes.fontId === font.id ? axes.values : NO_VALUES;
  const fontAxes = detail?.axes;
  const variation = useMemo(() => variationAt(fontAxes ?? [], values), [fontAxes, values]);
  // The OpenType switches are the page's, for every style (a style without a feature ignores it).
  const look = usePreviewStyle();
  const [toggles, setToggles] = useState<Toggles>({});
  const [lang, setLang] = useState<string | undefined>();
  const featureValues = pageFeatureValues(look.features, toggles);
  const features = featureSettings(featureValues);
  const slack = featureSlack(featureValues);
  const factsData = factsOf(facts.state);
  // Copy as CSS waits for the style's features, so it says the same whenever it's used.
  const copyWait = facts.state.status === "loading";
  const onCopyCss = () => {
    const style: CssStyle = {
      family: font.family,
      generic: font.monospace ? "monospace" : (factsData?.generic ?? null),
      weight: font.weight,
      width: font.width,
      italic: font.italic,
      axes: fontAxes ?? [],
      values,
      features: featureValues,
      // A font with Apple's own feature table may follow features its OpenType tables don't list.
      has: factsData && !factsData.appleFeatures ? new Set(factsData.features.map((f) => f.tag)) : null,
    };
    copyCss(style, `${font.family} ${face.style}`);
  };

  return (
    <PageMenu family={family} face={face}>
      <Tabs value={tab} onValueChange={(v) => onChange({ tab: v as FontPageTab })} className="min-h-0 flex-1 gap-0">
        <FontPageHeader
          tabs={
            <TabsList aria-label="Font page" activateOnFocus>
              {/* Each tab's word is its name: no tooltips. */}
              {tabs.map((t) => (
                <TabsTrigger key={t} value={t} aria-keyshortcuts={t === "info" ? shortcutAria(INFO_SHORTCUT, IS_MAC) : undefined}>
                  {TAB_LABELS[t]}
                </TabsTrigger>
              ))}
            </TabsList>
          }
          facts={headerFacts}
          details={{ shown: detailsShown, onToggle: () => onAnnounce(toggleDetails(place) ? "Details shown" : "Details hidden") }}
          family={family}
          face={face}
          placeName={placeName}
          headingRef={headingRef}
          busy={busy}
          onBack={onBack}
          onChoose={(styleKey) => onChange({ styleKey })}
          onActivate={onActivate}
          tagsAsk={tagsAsk}
        />
        <div className="@container/fontpage flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col">
        <ScrollPanel value="specimen">
          <SpecimenTab
            family={family}
            face={face}
            previewText={previewText}
            axes={fontAxes}
            variation={variation}
            features={features}
            slack={slack}
            lang={lang}
            busy={busy}
            onChoose={(styleKey) => onChange({ styleKey })}
            onActivate={onActivate}
          />
        </ScrollPanel>
        {/* The grid scrolls beside its panel, so the tab itself doesn't. */}
        <TabsContent value="characters" tabIndex={-1} className="flex min-h-0">
          <CharactersTab details={detailsShown} font={font} characters={characters} variation={variation} query={query} onQuery={setQuery} />
        </TabsContent>
        <ScrollPanel value="opentype">
          <OpenTypeTab
            font={font}
            profile={profile}
            facts={facts.state}
            retry={facts.retry}
            previewText={previewText}
            size={sizes.opentype}
            toggles={toggles}
            values={featureValues}
            onToggle={(tag, on, defaultOn) => setToggles((t) => setToggle(t, tag, on, defaultOn, look.features))}
            lang={lang}
            onLang={setLang}
            onReset={() => {
              setToggles({});
              setLang(undefined);
            }}
            variation={variation}
            onCopyCss={onCopyCss}
          />
        </ScrollPanel>
        {font.variable && (
          <ScrollPanel value="axes">
            <AxesTab
              font={font}
              profile={profile}
              previewText={previewText}
              size={sizes.axes}
              variation={variation}
              features={features}
              lang={lang}
              axes={detail ? detail.axes : null}
              values={values}
              onChange={(tag, v) => setAxes({ fontId: font.id, values: { ...values, [tag]: v } })}
              onSet={(next) => setAxes({ fontId: font.id, values: next })}
              instances={factsData?.instances ?? null}
              facts={facts.state}
              retry={facts.retry}
              onCopyCss={onCopyCss}
              copyWait={copyWait}
            />
          </ScrollPanel>
        )}
        <ScrollPanel value="info">
          <InfoTab
            face={face}
            detail={detail}
            characters={characters}
            profile={profile}
            locations={locations}
            onReveal={onReveal}
            facts={facts.state}
            retry={facts.retry}
          />
        </ScrollPanel>
        {(tab === "opentype" || tab === "axes") && barFor(tab)}
        </div>
        {detailsShown && place === "page" && (
          <section aria-label="Details" className="flex w-75 shrink-0 flex-col border-l @max-[720px]/fontpage:hidden">
            <PageDetails target={pageTarget(family, face)} locations={locations} revealLabel={revealLabel} />
          </section>
        )}
        </div>
      </Tabs>
    </PageMenu>
  );
}

/** Right-click text that's selected, or a field, for the normal menu (Copy, Paste). */
function wantsNativeMenu(e: React.MouseEvent) {
  const selection = window.getSelection();
  const target = e.target as HTMLElement;
  return (selection && !selection.isCollapsed && !!selection.toString().trim()) || !!target.closest("input, textarea, [role=slider]");
}

/**
 * Right-click anywhere on the page (or Shift-F10) for the font's menu (components/FontActions):
 * on a line in "All styles" it covers that style, elsewhere the whole family in its chosen style.
 */
function PageMenu({ family, face, children }: { family: Family; face: Face; children: React.ReactNode }) {
  const index = useTagIndex();
  const [line, setLine] = useState<Face | null>(null);
  return (
    // The line right-clicked is set as the menu opens (and kept while it closes).
    <ContextMenu>
      <ContextMenuTrigger
        render={<div className="flex min-h-0 flex-1 flex-col" />}
        onKeyDown={(e) => openMenuFromKeyboard(e)}
        onContextMenuCapture={(e) => {
          // Inside a popover (portaled, but React passes its events up) or on a field: the normal menu.
          if (!e.currentTarget.contains(e.target as Node) || wantsNativeMenu(e)) {
            e.stopPropagation();
            return;
          }
          const key = (e.target as HTMLElement).closest<HTMLElement>("[data-face-key]")?.dataset.faceKey;
          setLine((key && family.faces.find((f) => f.key === key)) || null);
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-56">
        <FontActionItems kind="context" target={pageTarget(family, face, line ?? undefined)} index={index} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
