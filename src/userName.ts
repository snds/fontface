import { useEffect, useState } from "react";
import { api } from "@/api";

let asked: Promise<string | null> | undefined;

/** The name of the person whose account this is ("Ada Lovelace"), for the foot of the sidebar.
 *  Read from the computer once, and never saved or sent anywhere. Null until known, or if the
 *  computer doesn't say. */
export function useUserName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    asked ??= api.userName().catch(() => null);
    void asked.then((n) => live && setName(n?.trim() || null));
    return () => {
      live = false;
    };
  }, []);
  return name;
}
