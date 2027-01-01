import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type AdobeFace, type AdobeStatus } from "@/api";

/** A family Creative Cloud has on, with its styles. */
export interface AdobeFamily {
  name: string;
  faces: AdobeFace[];
}

export interface AdobeView {
  status: AdobeStatus | null;
  loading: boolean;
  reload: () => void;
  families: AdobeFamily[];
  /** The families the toolbar's search keeps. */
  visible: AdobeFamily[];
}

/** The Adobe Fonts view's list (App keeps it, so the toolbar can count and search it): read
 *  again each time the view opens. Names only, from the OS. */
export function useAdobeView(shown: boolean, query: string, onStatus: (status: AdobeStatus) => void): AdobeView {
  const [status, setStatus] = useState<AdobeStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(() => {
    setLoading(true);
    api
      .adobeStatus()
      .then((s) => {
        setStatus(s);
        onStatus(s);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (shown) reload();
  }, [shown, reload]);
  const families = useMemo(() => {
    const map = new Map<string, AdobeFace[]>();
    for (const face of status?.faces ?? []) {
      const list = map.get(face.family);
      if (list) list.push(face);
      else map.set(face.family, [face]);
    }
    return [...map].map(([name, faces]) => ({ name, faces }));
  }, [status]);
  const q = query.trim().toLowerCase();
  const visible = useMemo(() => (q ? families.filter((f) => f.name.toLowerCase().includes(q)) : families), [families, q]);
  return { status, loading, reload, families, visible };
}
