import { useCallback, useEffect, useState } from "react";
import { toast } from "@unicron/ui/sonner";
import { api, type FactsAnswer, type FontDetail } from "@/api";
import { cssText, type CssStyle } from "@/cssExport";
import { unreadWords } from "@/fontInfo";
import { copyText } from "@/lib/clipboard";
import type { FaceState } from "@/fontLoader";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="type-label mb-2 text-text-label">{children}</h2>;
}

// The font page's sample texts, and how a font that can't draw them gets text it can.
export { PANGRAM, PARAGRAPH, paragraphText, waterfallText } from "@/sampleText";

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;

/** Why a face can't be drawn here, if it can't. */
export function FaceStateMessage({ state }: { state: FaceState }) {
  const text =
    state === "error"
      ? "This font can't be previewed."
      : state === "cloud"
        ? "This file is online-only. It will preview once your cloud drive downloads it."
        : state === "too-large"
          ? "This file is too large to preview."
          : null;
  if (!text) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground italic">
      <Icon name={state === "cloud" ? "cloud--download" : state === "too-large" ? "meter" : "warning"} size={14} />
      {text}
    </p>
  );
}

/** The chosen style's details (`get_font`): null while loading or if it couldn't be read. */
export function useFontDetail(fontId: number): FontDetail | null {
  const [detail, setDetail] = useState<{ id: number; detail: FontDetail | null } | null>(null);
  useEffect(() => {
    let live = true;
    api.getFont(fontId).then(
      (d) => live && setDetail({ id: fontId, detail: d }),
      () => live && setDetail({ id: fontId, detail: null }),
    );
    return () => {
      live = false;
    };
  }, [fontId]);
  return detail?.id === fontId ? detail.detail : null;
}

export type FactsState = { status: "loading" } | { status: "ready"; answer: FactsAnswer } | { status: "error"; message: string };

/**
 * The chosen style's facts (`font_facts`: OpenType features, named styles, embedding, more
 * names, languages, last turned on), read once `enabled` (the OpenType, Axes or Info tab shows
 * them). What was read stays while the style is the same. `retry` asks again (after an
 * online-only file has downloaded, say), showing "Reading…" meanwhile. A new `refresh` (the
 * style was turned on or off) asks again quietly, keeping what's shown until the answer comes,
 * so "Last turned on" follows (the file isn't read again: the back end keeps what it read).
 */
export function useFontFacts(fontId: number, enabled: boolean, refresh = ""): { state: FactsState; retry: () => void } {
  const [read, setRead] = useState<{ id: number; n: number; state: FactsState } | null>(null);
  const [asked, setAsked] = useState(0);
  const wanted = enabled || read?.id === fontId;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    setRead((r) => (r?.id === fontId && r.n === asked ? r : { id: fontId, n: asked, state: { status: "loading" } }));
    api.fontFacts(fontId).then(
      (answer) => live && setRead({ id: fontId, n: asked, state: { status: "ready", answer } }),
      // A quiet refresh that fails keeps what's shown.
      (e) =>
        live &&
        setRead((r) => (r?.id === fontId && r.n === asked && r.state.status === "ready" ? r : { id: fontId, n: asked, state: { status: "error", message: String(e) } })),
    );
    return () => {
      live = false;
    };
  }, [fontId, wanted, asked, refresh]);
  const retry = useCallback(() => setAsked((n) => n + 1), []);
  return { state: read?.id === fontId ? read.state : { status: "loading" }, retry };
}

/** The file's facts, if they were read. */
export const factsOf = (state: FactsState) => (state.status === "ready" ? state.answer.facts : null);

/**
 * Why the file's details aren't here: "Download to see details" for an online-only file (with
 * Check again, for once it has downloaded), or what stopped it. Nothing while it's read or once
 * it has been.
 */
export function FactsMessage({ state, retry, what = "details" }: { state: FactsState; retry: () => void; what?: string }) {
  if (state.status === "loading") return <p className="text-xs text-muted-foreground">Reading the font's {what}…</p>;
  const unread = state.status === "ready" ? state.answer.unread : null;
  if (state.status === "ready" && !unread) return null;
  const words =
    state.status === "error" ? { title: "Details unavailable", text: state.message } : unreadWords(unread!, state.answer.message);
  const cloud = unread === "cloud";
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 text-sm" role="status">
      <Icon name={cloud ? "cloud--download" : "information"} size={18} className="mt-px text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{words.title}</span>
        <span className="text-xs text-muted-foreground">{words.text}</span>
      </span>
      {(cloud || unread === "missing" || unread === "changed" || state.status === "error") && (
        <Button variant="outline" size="sm" onClick={retry}>
          <Icon name="renew" size={16} />
          Check again
        </Button>
      )}
    </div>
  );
}

/**
 * Copy as CSS: puts the style's CSS on the clipboard (cssExport.ts) and says so in a toast,
 * with the style's name. Called straight from the click, so the clipboard takes it.
 */
export function copyCss(style: CssStyle, name: string) {
  void copyText(cssText(style)).then((ok) =>
    ok ? toast.success("Copied as CSS", { description: name }) : toast.error("Couldn't copy the CSS"),
  );
}

/** The Axes and OpenType tabs' Copy as CSS button. `waiting`: greyed out while the style's
 *  features are still being read. Its words are its name: no tooltip. */
export function CopyCssButton({ onCopy, waiting = false }: { onCopy: () => void; waiting?: boolean }) {
  return (
    // Stays focusable while it waits, so focus doesn't fall out of the page.
    <Button variant="outline" size="sm" disabled={waiting} focusableWhenDisabled onClick={onCopy}>
      <Icon name="copy" size={16} />
      Copy as CSS
    </Button>
  );
}
