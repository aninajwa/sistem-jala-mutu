import { PERIODIC_FINDING_ACTION, PERIODIC_REVIEW_ACTION } from '../workflow/periodicReview';
import { ApiError, MutationOutcomeUnknown } from '../auth/client';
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
import { loadServerWorkflowParts, runServerActions, savedParts, serverActions, PartialRecordHold } from "../pages/serverWorkflow";
import { runSubmissionActions, stagedFormActions } from "../pages/serverStage4Submission";
import { runVervalActions, vervalFormActions, isActiveVervalFormEdit } from "../pages/serverStage3Periodic";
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
  // The package being read for the first time. While it loads, an open package shows the loading screen: its
  // stages would otherwise show the list's empty values (no calibrations, ...) and a review saved on them is wrong.
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  useEffect(() => {
    if (!shownId || shownLoaded) return;
    const controller = new AbortController();
    const first = packageStore.packages[shownId];
    if (!first.serverPreparation && !first.serverCalibration && !first.serverStage1Review) setDetailLoading(shownId);
    loadServerWorkflowParts(first, controller.signal)
      .then(({ state: next, issues }) => {
        if (controller.signal.aborted) return;
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [shownId]: next } }));
        if (issues.length) setMutationError(partialLoadNotice(issues));
      })
      .catch(error => { if (!controller.signal.aborted) setMutationError(error instanceof Error ? error.message : "Data paket dari server gagal dimuat."); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(null); });
    return () => { controller.abort(); setDetailLoading(current => current === shownId ? null : current); };
  // packageStore is read once per package; reloads happen after saves.
  }, [shownId, shownLoaded]);
  // A document upload changed the checklist (evidence link, version): re-read it.
  const [preparationReload, setPreparationReload] = useState(0);
  useEffect(() => {
    const bump = () => setPreparationReload(value => value + 1);
    window.addEventListener(PREPARATION_CHANGED, bump);
    return () => window.removeEventListener(PREPARATION_CHANGED, bump);
  }, []);
  const saving = useRef(false);
  // A change made while a save runs (a second checkbox ticked quickly) waits its turn and is applied to the fresh
  // server state, instead of being refused.
  const queued = useRef<Array<{
    packageId: string;
    role: WorkflowRole;
    update: (current: OperationalWorkflowState) => OperationalWorkflowState;
  }>>([]);
  const pendingNotSent = ' Perubahan berikutnya belum dikirim. Periksa kembali sebelum mengulangi.';
  const [drainTick, setDrainTick] = useState(0);
  const finishSave = () => {
    saving.current = false;
    if (queued.current.length) setDrainTick(tick => tick + 1);
  };
  // The upload changed the checklist version on the server: ticks made meanwhile wait for this re-read (else they
  // are saved with the old version and refused as "Checklist telah berubah").
  useEffect(() => {
    if (!shownId || !preparationReload) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      if (saving.current) { timer = setTimeout(run, 300); return; }
      saving.current = true;
      loadServerWorkflowParts(packageStore.packages[shownId], controller.signal)
        .then(({ state: next, issues }) => {
          if (controller.signal.aborted) return;
          setPackageStore(current => ({ ...current, packages: { ...current.packages, [shownId]: next } }));
          if (issues.length) setMutationError(partialLoadNotice(issues));
        })
        .catch(error => { if (!controller.signal.aborted) setMutationError(error instanceof Error ? error.message : "Data paket dari server gagal dimuat."); })
        .finally(finishSave);
    };
    run();
    return () => { clearTimeout(timer); controller.abort(); };
  // Runs only when an upload asks for it.
  }, [preparationReload]);
  const saveToServer = (update: (current: OperationalWorkflowState) => OperationalWorkflowState, activity?: string): true | undefined => {
    const previous = shownServerPackage && authenticatedRole ? { ...shownServerPackage, role: authenticatedRole } : null;
    if (!previous) { setMutationError("Perubahan tidak disimpan. Buka paket yang tersedia dari Paket Saya."); return; }
    if (detailLoading === previous.project.id) { setMutationError("Perubahan tidak disimpan. Data paket masih dimuat dari server; coba lagi sebentar."); return; }
    // Validate queued reviews after the preceding save and GET, including a note that a finding needs.
    const pending = { packageId: previous.project.id, role: previous.role, update };
    if (activity !== undefined && ((!saving.current && queued.current.length > 0) ||
        (saving.current && (activity === PERIODIC_REVIEW_ACTION || activity === PERIODIC_FINDING_ACTION)))) {
      queued.current.push(pending);
      return;
    }
    let proposed: OperationalWorkflowState;
    try { proposed = update(previous); }
    catch (error) { setMutationError(error instanceof Error ? error.message : "Perubahan tidak dapat disiapkan."); return; }
    if (proposed === previous) return;
    const violation = workflowMutationError(previous, proposed, previous.role);
    if (violation) { setMutationError("Perubahan tidak disimpan. " + violation); return; }
    let actions;
    try { actions = serverActions(previous, proposed); }
    catch (error) { setMutationError("Perubahan tidak disimpan. " + (error instanceof Error ? error.message : "")); return; }
    if (!actions) {
      // A repeated form value can still produce a client-only journal entry.
      const { events: _before, ...beforeData } = previous;
      const { events: _after, ...afterData } = proposed;
      if (JSON.stringify(beforeData) !== JSON.stringify(afterData)) {
        setMutationError("Perubahan tidak disimpan. Aksi ini belum tersambung ke server.");
      }
      return;
    }
    // A review is checked against the calibration rows; without them it would be saved against empty data.
    if (actions.stage === "calibrationReview" && !previous.serverCalibration) { setMutationError("Perubahan tidak disimpan. Data penugasan kalibrasi belum termuat; muat ulang halaman lalu coba lagi."); return; }
    const id = previous.project.id;
    // A case field typed without a status change: show it now, save it once typing stops (sync below).
    if (actions.stage === "corrections" && actions.corrections && !actions.corrections.creates.length
        && actions.corrections.updates.every(u => { const before = previous.corrections.find(c => c.id === u.kasus_id); return before && isCaseDraftEdit(before, u.data); })) {
      setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: proposed } }));
      window.dispatchEvent(new Event(SOURCE_FORM_CHANGED));
      // A dequeued draft also requires a render before another updater can read it.
      if (!saving.current && queued.current.length) {
        setDrainTick(tick => tick + 1);
        return true;
      }
      return;
    }
    if (saving.current) {
      if(actions.stage==="calibration"){setMutationError("Penugasan sebelumnya masih diproses. Periksa data server sebelum mengirim ulang.");return;}
      queued.current.push(pending);
      return;
    }
    saving.current = true;
    // Show the change at once; the server read below replaces it (or restores the old state on failure).
    if(actions.stage!=="calibration" && actions.stage!=="preparation")setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: proposed } }));
    let saveError = "";
    let uncertain = false;
    let partialHold = false;
    let discardedChanges = false;
    runServerActions(id, actions)
      .catch(error => {
        uncertain = error instanceof MutationOutcomeUnknown || error instanceof TypeError || (error instanceof ApiError && error.status >= 500);
        partialHold = error instanceof PartialRecordHold;
        saveError = partialHold ? error.message : uncertain ? "Belum pasti tersimpan. Memeriksa data terbaru…" :
          "Perubahan tidak disimpan. " + (error instanceof Error ? error.message : "Server menolak permintaan.");
        if (partialHold || uncertain || actions.stage === 'verval' ||
            (error instanceof ApiError && (error.status === 409 || error.status === 401 || error.status === 403))) {
          discardedChanges = queued.current.length > 0;
          queued.current.length = 0;
          if (discardedChanges) saveError += pendingNotSent;
        }
        setMutationError(saveError);
      })
      // More changes waiting: re-read only what this save wrote; the last save of the queue re-reads everything.
      .then(() => loadServerWorkflowParts(previous, undefined, undefined, undefined, queued.current.length ? savedParts(actions) : undefined))
      .then(({ state: next, issues }) => {
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: next } }));
        const pendingAfterRead = issues.length > 0 && queued.current.length > 0;
        if (pendingAfterRead) queued.current.length = 0;
        if (partialHold && actions.stage==='daily') {
          const pending=next.dailyRecords.filter(record=>next.cycle.heldRecordIds.includes(record.id)&&record.state==='Tercatat');
          const holdNotice = issues.length ? 'Penahanan mungkin tersimpan sebagian. Muat ulang paket sebelum melanjutkan.' :
            pending.length ? `${pending.length} rekaman masih Tercatat. Periksa periode dan gunakan Tahan data periode untuk melanjutkan rekaman yang belum berubah.` :
            'Periksa periode dan status penahanan yang terbaca kembali.';
          setMutationError(holdNotice + (discardedChanges || pendingAfterRead ? pendingNotSent : ''));
        }
        else if (uncertain) {
          const reconciled = issues.length ? 'Belum pasti tersimpan. Sebagian data belum dapat diperiksa.' :
            'Data server telah dimuat ulang. Periksa status dan isian terakhir sebelum mencoba lagi.';
          setMutationError(reconciled + (discardedChanges || pendingAfterRead ? pendingNotSent : ''));
        }
        else if (issues.length) {
          setMutationError([saveError, partialLoadNotice(issues)].filter(Boolean).join(" ") + (pendingAfterRead && !discardedChanges ? pendingNotSent : ''));
        }
      })
      .catch(() => {
        const pending = discardedChanges || queued.current.length > 0;
        queued.current.length = 0;
        setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: previous } }));
        setMutationError("Data paket belum dapat dibaca ulang dari server. Muat ulang halaman." + (pending ? pendingNotSent : ''));
      })
      .finally(finishSave);
    return undefined;
  };
  // Runs after React rendered the reloaded server state, so the queued changes start from it (and its versions).
  // One change per save: R28's guard accepts a single checklist item per commit.
  useEffect(() => {
    // A rejected, unchanged or unmapped entry has no async save to finish.
    // Keep draining it synchronously until a write owns the slot or the queue is empty.
    while (!saving.current && queued.current.length) {
      const next = queued.current.shift()!;
      if (next.packageId !== shownId || next.role !== authenticatedRole) {
        setMutationError('Perubahan dalam antrean belum dikirim karena paket atau peran berubah.');
        continue;
      }
      if (saveToServer(next.update)) break;
    }
  // Only when a save finished with changes waiting.
  }, [drainTick]);

  // R28 keeps the PIC's staged (V&V bertahap) form and the audit forms in the browser without a commit: save them shortly after they change.
  // shortcut: answers typed while that save runs are replaced by the server copy on the reload (rare; type again).
  const latestShown = useRef(shownServerPackage);
  latestShown.current = shownServerPackage;
  useEffect(() => {
    if (!authenticatedRole) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let vervalEdit: { scope: string; phase: string } | undefined;
    const sync = (event?: Event) => {
      const shown = latestShown.current;
      const edit = (event as CustomEvent<typeof vervalEdit> | undefined)?.detail;
      if (shown && isActiveVervalFormEdit({ ...shown, role: authenticatedRole }, edit)) vervalEdit = edit;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const shown = latestShown.current;
        if (!shown) return;
        if (saving.current || queued.current.length) { sync(); return; }
        const current = { ...shown, role: authenticatedRole };
        const staged = stagedFormActions(current), audit = staged ? null : auditFormActions(current);
        const id = shown.project.id;
        const cases = staged || audit ? null : caseDraftActions(current);
        if (cases) {
          saving.current = true;
          let failed = false;
          runCorrectionActions(id, cases)
            .catch(error => {
              failed = true;
              const pending = queued.current.length > 0;
              queued.current.length = 0;
              const message = error instanceof MutationOutcomeUnknown
                ? 'Status simpan tindakan perbaikan belum pasti. Periksa hasil baca ulang.'
                : 'Tindakan perbaikan belum seluruhnya dikonfirmasi. ' + (error instanceof Error ? error.message : 'Server menolak permintaan.');
              setMutationError(message + (pending ? pendingNotSent : '') + ' Periksa dan masukkan kembali isian yang belum tersimpan.');
            })
            .then(() => readServerCases(id))
            .then(rows => setPackageStore(store => {
              const kept = keepTypedCases(store.packages[id] ?? shown, failed ? [] : cases, rows);
              // Typed again while saving: save that too (sync is debounced, so a repeated call is harmless).
              if (kept.pending) queueMicrotask(() => sync());
              return { ...store, packages: { ...store.packages, [id]: kept.state } };
            }))
            .catch(() => {
              const pending = queued.current.length > 0;
              queued.current.length = 0;
              setMutationError("Tindakan perbaikan belum dapat dibaca ulang dari server. Muat ulang halaman." + (pending ? pendingNotSent : ''));
            })
            .finally(finishSave);
          return;
        }
        let verval: ReturnType<typeof vervalFormActions> = null;
        if (!staged && !audit && !cases) { try { verval = isActiveVervalFormEdit(current, vervalEdit) ? vervalFormActions(current) : null; } catch { verval = null; } }
        if (!staged && !audit) vervalEdit = undefined;
        if (!staged && !audit && !verval) return;
        saving.current = true;
        let uncertain = false;
        let discardedChanges = false;
        (staged ? runSubmissionActions(id, staged) : audit ? runAuditActions(id, audit) : runVervalActions(id, verval!))
          .catch(error => {
            uncertain = error instanceof MutationOutcomeUnknown ||
              (error instanceof ApiError && error.status >= 500);
            if (uncertain || verval) {
              discardedChanges = queued.current.length > 0;
              queued.current.length = 0;
              vervalEdit = undefined;
            }
            const message = uncertain ? "Belum pasti tersimpan. Memeriksa data terbaru…" :
              "Form checklist tidak tersimpan. " + (error instanceof Error ? error.message : "Server menolak permintaan.");
            setMutationError(message + (discardedChanges ? pendingNotSent : ''));
          })
          .then(() => loadServerWorkflowParts(shown))
          .then(({ state: next, issues }) => {
            setPackageStore(current => ({ ...current, packages: { ...current.packages, [id]: next } }));
            const pending = issues.length > 0 && queued.current.length > 0;
            if (pending) queued.current.length = 0;
            if (uncertain || issues.length) {
              const message = issues.length ? partialLoadNotice(issues) :
                "Data server telah dimuat ulang. Periksa formulir periode sebelum mencoba lagi.";
              setMutationError(message + (pending || discardedChanges ? pendingNotSent : ''));
            }
          })
          .catch(() => {
            const pending = queued.current.length > 0 || discardedChanges;
            queued.current.length = 0;
            setMutationError("Data paket belum dapat dibaca ulang dari server. Muat ulang halaman." + (pending ? pendingNotSent : ''));
          })
          .finally(finishSave);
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
      saveToServer(update, _activity);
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
    serverLoading: serverLoading || (detailLoading !== null && detailLoading === activePackageId),
  };
}
