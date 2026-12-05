import { useCallback, useEffect, useState } from "react";
import { contextNotesRequest, loadMyNotes, type NoteNotification, type NoteOperation, type ServerNotes } from "../../pages/serverContextNotes";

/** Fired after any note change, so the topbar bell and the Notifikasi page read again. */
export const NOTES_CHANGED = "jala-notes-changed";
const notesChanged = () => window.dispatchEvent(new Event(NOTES_CHANGED));

/** Logged-in users: the package's notes from the server; `run` sends one operation and keeps the server's answer. */
export function useServerNotes(packageId: string, enabled: boolean) {
  const [data, setData] = useState<ServerNotes | null>(null);
  const [error, setError] = useState("");
  const run = useCallback(async (op: NoteOperation) => {
    try {
      setData(await contextNotesRequest(packageId, op));
      setError("");
      if (op.kind !== "read") notesChanged();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Catatan gagal diproses. Coba lagi.");
      return false;
    }
  }, [packageId]);
  useEffect(() => { if (enabled) void run({ kind: "read" }); }, [enabled, run]);
  return { data, error, run };
}

/** Logged-in users: the notes addressed to them across their packages, for the R28 Notifikasi page. */
export function useMyNotes(enabled: boolean, refreshKey = "") {
  const [notes, setNotes] = useState<NoteNotification[]>([]);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setNotes(await loadMyNotes()); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Catatan gagal dimuat."); }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void reload();
    window.addEventListener(NOTES_CHANGED, reload);
    return () => window.removeEventListener(NOTES_CHANGED, reload);
  }, [enabled, reload, refreshKey]);
  /** Same per-person read status as the note buttons in the stages. */
  const markRead = useCallback(async (items: NoteNotification[]) => {
    try {
      for (const item of items) await contextNotesRequest(item.packageId, { kind: "markRead", id: item.noteId });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Catatan gagal ditandai dibaca."); }
    notesChanged();
  }, []);
  return { notes, error, markRead };
}
