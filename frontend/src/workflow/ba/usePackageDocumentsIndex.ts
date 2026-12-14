import { useEffect, useState } from "react";
import { BA_SERVER_LOADED, ensureServerBa, serverBaOn } from "./serverBa";
import { BA_DOCUMENT_CHANGED } from "./documentRepository";

/** Reads assigned package BA indexes in bounded batches and distinguishes load errors from empty results. */
export function usePackageDocumentsIndex(packageIds: readonly string[], enabled: boolean) {
  const [, refresh] = useState(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const key = [...new Set(packageIds)].filter(id => /^[1-9]\d*$/.test(id)).sort().join(",");
  useEffect(() => {
    const changed = () => refresh(value => value + 1);
    window.addEventListener(BA_SERVER_LOADED, changed);
    window.addEventListener(BA_DOCUMENT_CHANGED, changed);
    return () => {
      window.removeEventListener(BA_SERVER_LOADED, changed);
      window.removeEventListener(BA_DOCUMENT_CHANGED, changed);
    };
  }, []);
  useEffect(() => {
    setFailed(new Set());
    if (!enabled || !key || !serverBaOn()) return;
    let active = true;
    const ids = key.split(",");
    async function load() {
      for (let i = 0; active && i < ids.length; i += 4) {
        await Promise.all(ids.slice(i, i + 4).map(id => ensureServerBa(id).catch(() => {
          if (active) setFailed(previous => new Set([...previous, id]));
        })));
      }
    }
    void load();
    return () => { active = false; };
  }, [key, enabled]);
  return failed;
}
