import { useCallback, useEffect, useState } from "react";
import { contextNotesRequest, type NoteOperation, type ServerNotes } from "../../pages/serverContextNotes";

/** Logged-in users: the package's notes from the server; `run` sends one operation and keeps the server's answer. */
export function useServerNotes(packageId: string, enabled: boolean) {
  const [data, setData] = useState<ServerNotes | null>(null);
  const [error, setError] = useState("");
  const run = useCallback(async (op: NoteOperation) => {
    try {
      setData(await contextNotesRequest(packageId, op));
      setError("");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Catatan gagal diproses. Coba lagi.");
      return false;
    }
  }, [packageId]);
  useEffect(() => { if (enabled) void run({ kind: "read" }); }, [enabled, run]);
  return { data, error, run };
}
