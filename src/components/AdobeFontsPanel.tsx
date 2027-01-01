import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { AdobeFace } from "@/api";
import { Button } from "@unicron/ui/button";
import { EmptyState } from "@unicron/ui/empty";
import { Icon } from "@unicron/ui/icon";
import { Spinner } from "@unicron/ui/spinner";
import { cn } from "@/lib/utils";
import type { AdobeFamily, AdobeView } from "./adobe";
import { META, NAME_COLUMN, rowClass } from "./library/rowLook";
import { NoticeLine } from "./NoticeLine";
import { PREVIEW_BAR_SPACE } from "./PreviewBar";
import { PreviewText } from "./PreviewText";
import { Tip } from "./Tip";

const LINKS = {
  browse: "https://fonts.adobe.com/fonts",
  mine: "https://fonts.adobe.com/my_fonts",
  app: "https://www.adobe.com/creativecloud/desktop-app.html",
  search: (family: string) => `https://fonts.adobe.com/search?query=${encodeURIComponent(family)}`,
};

const open = (url: string) => openUrl(url).catch(() => {});

/** The face to preview a family with: Regular-like and upright if there is one. */
function previewFace(faces: AdobeFace[]): AdobeFace {
  const upright = (f: AdobeFace) => !/italic|oblique/i.test(f.style);
  return (
    faces.find((f) => upright(f) && /^(regular|book|roman|normal|text)$/i.test(f.style.trim())) ??
    faces.find(upright) ??
    faces[0]
  );
}

/** The toolbar's own buttons on Adobe Fonts. */
export function AdobeActions({ view }: { view: AdobeView }) {
  return (
    <>
      <Tip tip="Refresh">
        <Button variant="ghost" size="icon-sm" aria-label="Refresh" onClick={view.reload} disabled={view.loading} focusableWhenDisabled>
          <Icon name="renew" size={18} className={cn(view.loading && "animate-spin")} />
        </Button>
      </Tip>
      <Button variant="outline" size="sm" className="shrink-0" onClick={() => open(LINKS.browse)}>
        Browse Adobe Fonts
        <Icon name="launch" size={16} />
      </Button>
    </>
  );
}

/**
 * Adobe Fonts are licensed for use through Creative Cloud only. Fontface lists the ones Creative
 * Cloud has turned on (names from the OS), draws them through the OS by name, and sends the user
 * to Adobe to change anything. It never opens, copies or switches the files. Rows read like the
 * library's, with Creative Cloud's lock where the switch would be; a family opens to show its
 * styles. The preview bar's text, size and styling apply to the previews.
 */
export function AdobeFontsPanel({ view, query, previewText, size }: { view: AdobeView; query: string; previewText: string; size: number }) {
  const { status, visible } = view;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (name: string) =>
    setExpanded((was) => {
      const next = new Set(was);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  if (!status) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner aria-hidden className="size-4.5" />
        Checking Creative Cloud…
      </div>
    );
  }
  if (!status.supported) return <EmptyState size="sm" icon="information" title="Not available on this system yet" body="Listing Adobe Fonts is built for macOS first." />;
  if (status.faces.length === 0) {
    return status.appInstalled ? (
      <EmptyState
        size="sm"
        icon="font--off"
        title="No Adobe Fonts are turned on"
        body="Turn fonts on at fonts.adobe.com or in the Creative Cloud app. Fonts added for “Adobe apps only” don't show up here, because other apps can't use them."
      />
    ) : (
      <EmptyState
        size="sm"
        icon="cloud--offline"
        title="Creative Cloud isn't installed"
        body="Install the Creative Cloud desktop app and sign in to use Adobe Fonts. Fonts it turns on show up here."
        action={
          <Button onClick={() => open(LINKS.app)}>
            Get Creative Cloud
            <Icon name="launch" size={16} />
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <NoticeLine text="Creative Cloud turns these on and off, so you manage them there. Fontface never opens or copies Adobe's font files.">
        <Button size="sm" variant="ghost" onClick={() => open(LINKS.mine)}>
          My Adobe Fonts
          <Icon name="launch" size={16} />
        </Button>
      </NoticeLine>
      {visible.length === 0 ? (
        <EmptyState size="sm" icon="search" title={`No Adobe Fonts match “${query.trim()}”.`} />
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto fade-y px-2 pt-1.5"
          // Room under the last family, and when one is scrolled into view, for the preview bar.
          style={{ paddingBottom: PREVIEW_BAR_SPACE, scrollPaddingBottom: PREVIEW_BAR_SPACE }}
          role="list"
          aria-label="Adobe Fonts turned on by Creative Cloud"
        >
          {visible.map((family) => (
            <FamilyRow key={family.name} family={family} isOpen={expanded.has(family.name)} onToggle={() => toggle(family.name)} previewText={previewText} size={size} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Drawn by the OS through the font's registered name, and fitted from the canvas's measurement
 *  of the drawn text. Nothing is read from Adobe's files. */
function Preview({ face, text, typed, size }: { face: AdobeFace; text: string; typed: boolean; size: number }) {
  return (
    <div className="min-w-0 flex-1">
      <PreviewText fontFamily={`"${face.postscriptName}", "${face.family}"`} text={text} typed={typed} size={size} ready />
    </div>
  );
}

function FamilyRow({ family: { name, faces }, isOpen, onToggle, previewText, size }: { family: AdobeFamily; isOpen: boolean; onToggle: () => void; previewText: string; size: number }) {
  return (
    <div role="listitem">
      <div className={rowClass(false, false)}>
        <Tip tip={isOpen ? "Collapse" : "Expand"}>
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute top-1/2 left-1 size-6 -translate-y-1/2"
            aria-label={isOpen ? `Collapse ${name}` : `Expand ${name}`}
            aria-expanded={isOpen}
            onClick={onToggle}
          >
            <Icon name="chevron--right" size={16} className={cn("text-text-label transition-transform", isOpen && "rotate-90")} />
          </Button>
        </Tip>
        <div className={NAME_COLUMN}>
          <span className="type-ui-emphasis fade-truncate">{name}</span>
          <span className={META}>
            {faces.length} {faces.length === 1 ? "style" : "styles"} · Creative Cloud
          </span>
        </div>
        <Preview face={previewFace(faces)} text={previewText || name} typed={!!previewText} size={size} />
        <span className="flex shrink-0 items-center gap-2">
          <Tip tip="Find on Adobe Fonts">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Find ${name} on Adobe Fonts`}
              className="opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100"
              onClick={() => open(LINKS.search(name))}
            >
              <Icon name="launch" size={16} />
            </Button>
          </Tip>
          <Icon name="locked" size={16} className="text-text-label" />
          <span className="type-caption text-text-label">
            <span className="sr-only">Turned on by </span>Creative Cloud
          </span>
        </span>
      </div>
      {isOpen && (
        <ul aria-label={`${name} styles`}>
          {faces.map((face) => (
            <li key={face.postscriptName} className={cn(rowClass(false, false), "pl-13 before:absolute before:inset-y-0 before:left-4 before:w-px before:bg-border")}>
              <div className={cn(NAME_COLUMN, "w-47 @max-[640px]/row:w-35")}>
                <span className="type-ui fade-truncate">{face.style}</span>
              </div>
              <Preview face={face} text={previewText || `${name} ${face.style}`} typed={!!previewText} size={size} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
