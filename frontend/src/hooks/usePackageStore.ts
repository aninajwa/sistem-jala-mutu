import { retainCorrectionRevisionHistory } from "../workflow/correctionRevisionHistory";
import {INITIAL_WORKFLOW} from '../workflow/model';
import {workflowMutationError} from '../workflow/access/workflowMutationGuard';
import {packageRepository} from '../workflow/repository/packageRepository';
import {localPrincipal,canViewPackage,visiblePackages,isRoleTestMode} from '../workflow/access/packageAccess';
import {resolveEditablePackageId} from '../workflow/access/resolveEditablePackageId';
import { localPersistence } from '../workflow/repository/localPersistence';
import { addCorrectionDemoPackages } from "../workflow/testing/correctionDemoPackages";
import { loadServerPackages, serverPrincipal } from "../pages/serverPackages";
import { caseDraftActions, isCaseDraftEdit, keepTypedCases, loadOpenCorrections, readServerCases, runCorrectionActions } from "../pages/serverCorrections";
import { PREPARATION_CHANGED } from "../pages/serverPreparation";
import { loadServerWorkflowParts, runServerActions, serverActions } from "../pages/serverWorkflow";
import { runSubmissionActions, stagedFormActions } from "../pages/serverStage4Submission";
import { auditFormActions, runAuditActions } from "../pages/serverStage5Audit";
import { SOURCE_FORM_CHANGED } from "../workflow/repository/workflowReconciliation";

/** One notice for the parts of a server package that did not load; the rest of the package still shows. */
const partialLoadNotice = (issues: string[]) =>
  issues.length ? `Sebagian data paket belum dapat dimuat (bagian lain tetap tampil): ${issues.join("; ")}` : "";

import { useCallback,useEffect,useRef,useState } from "react";

import type {
OperationalWorkflowState,
WorkflowRole,
} from '../workflow/model';

import {
PACKAGE_STORE_KEY,
loadWorkflowPackageStore,
type WorkflowPackageStore,
} from '../workflow/packageStore';


/** With authenticatedRole, packages come from the backend (/api/paket); no local demo data or saves. */
export function usePackageStore(authenticatedRole?: WorkflowRole) {
  const [mutationError, setMutationError] = useState("");
  const [serverLoading, setServerLoading] = useState(Boolean(authenticatedRole));
  const [packageStore, setPackageStore] =
  useState<WorkflowPackageStore>(() => {
    if (authenticatedRole) return { activePackageId: null, activeRole: authenticatedRole, packages: {} };
    const saved = packageRepository.load();

    return import.meta.env.DEV
      ? addCorrectionDemoPackages(saved)
      : saved;
  });

  useEffect(() => {
    if (!authenticatedRole) return;
    const controller = new AbortController();
    setServerLoading(true);
    loadServerPackages(authenticatedRole, controller.signal)
      .then(packages => loadOpenCorrections(packages, controller.signal))
      .then(packages => { if (!controller.signal.aborted) setPackageStore(current => ({ ...current, packages })); })
      .catch(error => { if (!controller.signal.aborted) setMutationError(error instanceof Error ? error.message : "Daftar paket server gagal dimuat."); })
      .finally(() => { if (!controller.signal.aborted) setServerLoading(false); });
    return () => controller.abort();
  }, [authenticatedRole]);

  // Penyimpanan sementara sebelum integrasi API.
  useEffect(() => {
    if (authenticatedRole) return;
    try {
      packageRepository.save(packageStore);
    } catch (error) {
      console.error('Gagal menyimpan paket:', error);
      setMutationError("Penyimpanan paket gagal. Perubahan mungkin hilang saat halaman dimuat ulang.");
    }
  }, [packageStore, authenticatedRole]);

  const principal=authenticatedRole
    ? serverPrincipal(authenticatedRole,Object.keys(packageStore.packages))
    : localPrincipal(packageStore.activeRole,packageStore.packages);
  const scopedPackages=visiblePackages(packageStore.packages,principal);
  const activePackageId = packageStore.activePackageId&&scopedPackages[packageStore.activePackageId]?packageStore.activePackageId:null;

  const activePackage = activePackageId
    ? packageStore.packages[activePackageId]
    : undefined;

  // Dipakai halaman umum yang masih memerlukan
  // struktur workflow, bukan sebagai paket aktif.
  const workflow =
    activePackage ??
    Object.values(scopedPackages)[0] ?? { ...INITIAL_WORKFLOW, role: packageStore.activeRole, project: { ...INITIAL_WORKFLOW.project, id: '__NO_ASSIGNED_PACKAGE__', packageName: 'Tidak ada paket dalam penugasan', contractor: '', contractNumber: '', routes: [], surveyTypes: [] } };

  const openPackage = (id: string): boolean => {
    if (!packageStore.packages[id]||!canViewPackage(principal,packageStore.packages[id])) {
      return false;
    }

    setPackageStore(current => ({
      ...current,
      activePackageId: id,
    }));

    return true;
  };

  const closePackage = () => {
    setPackageStore(current => ({
      ...current,
      activePackageId: null,
    }));
  };

  const setRole = (role: WorkflowRole) => {
    if(!isRoleTestMode()&&role!==packageStore.activeRole)return;
    setPackageStore(current => ({
      ...current,
      activeRole: role,
      packages: Object.fromEntries(
        Object.entries(current.packages).map(
          ([id, state]) => [
            id,
            { ...state, role },
          ],
        ),
      ),
    }));
  };

  // Server mode: read the wired stages (Tahap 0, Tahap 1 penugasan + pemeriksaan, Tahap 2 produksi) of the package on screen once; saves reload them.
  const shownServerPackage = authenticatedRole && packageStore.packages[workflow.project.id] ? workflow : null;
  const shownId = shownServerPackage?.project.id ?? null;
  const shownLoaded = Boolean(shownServerPackage?.serverPreparation && shownServerPackage.serverCalibration && shownServerPackage.serverStage1Review && shownServerPackage.serverStage2Production && shownServerPackage.serverDaily && shownServerPackage.serverVerval && shownServerPackage.serverSubmission && shownServerPackage.serverAudit && shownServerPackage.serverAcceptance);
  useEffect(() => {
    if (!shownId || shownLoaded) return;
    const controller = new AbortController();
    loadServerWorkflowParts(packageStore.packages[shownId], controller.signal)
      .then(({ state: next, issues }) => {
        if (controller.signal.aborted) return;
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [shownId]: next } }));
        if (issues.length) setMutationError(partialLoadNotice(issues));
      })
      .catch(error => { if (!controller.signal.aborted) setMutationError(error instanceof Error ? error.message : "Data paket dari server gagal dimuat."); });
    return () => controller.abort();
  // packageStore is read once per package; reloads happen after saves.
  }, [shownId, shownLoaded]);
  // A document upload changed the checklist (evidence link, version): re-read it.
  const [preparationReload, setPreparationReload] = useState(0);
  useEffect(() => {
    const bump = () => setPreparationReload(value => value + 1);
    window.addEventListener(PREPARATION_CHANGED, bump);
    return () => window.removeEventListener(PREPARATION_CHANGED, bump);
  }, []);
  useEffect(() => {
    if (!shownId || !preparationReload) return;
    const controller = new AbortController();
    loadServerWorkflowParts(packageStore.packages[shownId], controller.signal)
      .then(({ state: next, issues }) => {
        if (controller.signal.aborted) return;
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [shownId]: next } }));
        if (issues.length) setMutationError(partialLoadNotice(issues));
      })
      .catch(error => { if (!controller.signal.aborted) setMutationError(error instanceof Error ? error.message : "Data paket dari server gagal dimuat."); });
    return () => controller.abort();
  // Runs only when an upload asks for it.
  }, [preparationReload]);

  const saving = useRef(false);
  const saveToServer = (update: (current: OperationalWorkflowState) => OperationalWorkflowState) => {
    const previous = shownServerPackage && authenticatedRole ? { ...shownServerPackage, role: authenticatedRole } : null;
    if (!previous) { setMutationError("Perubahan tidak disimpan. Buka paket yang tersedia dari Paket Saya."); return; }
    const proposed = update(previous);
    if (proposed === previous) return;
    const violation = workflowMutationError(previous, proposed, previous.role);
    if (violation) { setMutationError("Perubahan tidak disimpan. " + violation); return; }
    let actions;
    try { actions = serverActions(previous, proposed); }
    catch (error) { setMutationError("Perubahan tidak disimpan. " + (error instanceof Error ? error.message : "")); return; }
    if (!actions) { setMutationError("Perubahan tidak disimpan. Aksi ini belum tersambung ke server."); return; }
    const id = previous.project.id;
    // A case field typed without a status change: show it now, save it once typing stops (sync below).
    if (actions.stage === "corrections" && actions.corrections && !actions.corrections.creates.length
        && actions.corrections.updates.every(u => { const before = previous.corrections.find(c => c.id === u.kasus_id); return before && isCaseDraftEdit(before, u.data); })) {
      setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: proposed } }));
      window.dispatchEvent(new Event(SOURCE_FORM_CHANGED));
      return;
    }
    if (saving.current) { setMutationError("Penyimpanan sebelumnya masih berjalan. Tunggu sebentar."); return; }
    saving.current = true;
    // Show the change at once; the server read below replaces it (or restores the old state on failure).
    setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: proposed } }));
    let saveError = "";
    runServerActions(id, actions)
      .catch(error => { saveError = "Perubahan tidak disimpan. " + (error instanceof Error ? error.message : "Server menolak permintaan."); setMutationError(saveError); })
      .then(() => loadServerWorkflowParts(previous))
      .then(({ state: next, issues }) => {
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: next } }));
        if (issues.length) setMutationError([saveError, partialLoadNotice(issues)].filter(Boolean).join(" "));
      })
      .catch(() => {
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: previous } }));
        setMutationError("Data paket belum dapat dibaca ulang dari server. Muat ulang halaman.");
      })
      .finally(() => { saving.current = false; });
  };

  // R28 keeps the PIC's staged (V&V bertahap) form and the audit forms in the browser without a commit: save them shortly after they change.
  // shortcut: answers typed while that save runs are replaced by the server copy on the reload (rare; type again).
  const latestShown = useRef(shownServerPackage);
  latestShown.current = shownServerPackage;
  useEffect(() => {
    if (!authenticatedRole) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const shown = latestShown.current;
        if (!shown) return;
        if (saving.current) { sync(); return; }
        const current = { ...shown, role: authenticatedRole };
        const staged = stagedFormActions(current), audit = staged ? null : auditFormActions(current);
        const id = shown.project.id;
        const cases = staged || audit ? null : caseDraftActions(current);
        if (cases) {
          saving.current = true;
          runCorrectionActions(id, cases)
            .catch(error => setMutationError("Tindakan perbaikan tidak tersimpan. " + (error instanceof Error ? error.message : "Server menolak permintaan.")))
            .then(() => readServerCases(id))
            .then(rows => setPackageStore(store => {
              const kept = keepTypedCases(store.packages[id] ?? shown, cases, rows);
              // Typed again while saving: save that too (sync is debounced, so a repeated call is harmless).
              if (kept.pending) queueMicrotask(sync);
              return { ...store, packages: { ...store.packages, [id]: kept.state } };
            }))
            .catch(() => setMutationError("Data paket belum dapat dibaca ulang dari server. Muat ulang halaman."))
            .finally(() => { saving.current = false; });
          return;
        }
        if (!staged && !audit) return;
        saving.current = true;
        (staged ? runSubmissionActions(id, staged) : runAuditActions(id, audit!))
          .catch(error => setMutationError("Form checklist tidak tersimpan. " + (error instanceof Error ? error.message : "Server menolak permintaan.")))
          .then(() => loadServerWorkflowParts(shown))
          .then(({ state: next }) => setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: next } })))
          .catch(() => setMutationError("Data paket belum dapat dibaca ulang dari server. Muat ulang halaman."))
          .finally(() => { saving.current = false; });
      }, 800);
    };
    window.addEventListener(SOURCE_FORM_CHANGED, sync);
    return () => { clearTimeout(timer); window.removeEventListener(SOURCE_FORM_CHANGED, sync); };
  }, [authenticatedRole]);

  const updateWorkflow = (
    update: (
      current: OperationalWorkflowState,
    ) => OperationalWorkflowState,
    _activity: string,
    _object: string,
  ) => {
    setMutationError("");
    if (authenticatedRole) {
      saveToServer(update);
      return;
    }
    setPackageStore(current => {
      // The stage workspace renders the first role-visible package when a
      // direct URL has no active selection. Persist the same package when
      // the user first edits, rather than silently discarding the update.
      const visible = visiblePackages(
        current.packages,
        localPrincipal(current.activeRole, current.packages),
      );
      const id = resolveEditablePackageId(current.activePackageId, Object.keys(visible));
      if (!id || id !== workflow.project.id || current.activeRole !== packageStore.activeRole) {
        queueMicrotask(() => setMutationError("Perubahan tidak disimpan. Buka paket yang tersedia dari Paket Saya."));
        return current;
      }
      const previous = visible[id];

      const proposed=update({...previous,role:current.activeRole});
      const violation=workflowMutationError({...previous,role:current.activeRole},proposed,current.activeRole);
      if (violation) {
        queueMicrotask(() => setMutationError("Perubahan tidak disimpan. " + violation));
        return current;
      }
      return {...current,activePackageId:id,packages:{...current.packages,[id]:retainCorrectionRevisionHistory(previous, proposed, _activity)}};
    });
  };

  // Notifikasi needs every package's stages, not only the one on screen. Packages are read one after another;
  // shortcut: no server-side task list yet, so this costs one full read per package per visit of Notifikasi.
  const loadingAll = useRef(false);
  const packageStoreRef = useRef(packageStore);
  packageStoreRef.current = packageStore;
  const loadAllServerPackages = useCallback(() => {
    if (!authenticatedRole || loadingAll.current) return;
    loadingAll.current = true;
    void (async () => {
      for (const id of Object.keys(scopedPackages)) {
        const state = packageStoreRef.current.packages[id];
        if (!state || state.serverVerval) continue;
        try {
          const { state: next } = await loadServerWorkflowParts(state);
          setPackageStore(current => current.packages[id]?.serverVerval ? current : { ...current, packages: { ...current.packages, [id]: next } });
        } catch { /* the package keeps its summary; Notifikasi shows what is known */ }
      }
      loadingAll.current = false;
    })();
  }, [authenticatedRole, scopedPackages]);

  return {
    loadAllServerPackages,
    packageStore,
    scopedPackages,
    principal,
    activePackageId,
    activePackage,
    workflow,
    openPackage,
    closePackage,
    setRole,
    updateWorkflow,
    mutationError,
    clearMutationError: () => setMutationError(""),
    serverLoading,
  };
}
