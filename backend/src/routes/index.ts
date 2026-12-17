import { Router, type IRouter } from "express";
import healthRouter from "./health";
import paketRouter from "./paket";
import adminUsersRouter from "./admin-users";
import adminAuditTrailRouter from "./admin-audit-trail";
import adminRoleManagementRouter from "./admin-role-management";
import adminMasterManualRouter from "./admin-master-manual";
import adminDataMasterRouter from "./admin-data-master";
import adminKeamananAkunRouter from "./admin-keamanan-akun";
import notifikasiR28Router from "./notifikasi-r28";
import jatuhTempoR28Router from "./jatuh-tempo-r28";

const router: IRouter = Router();

router.use(healthRouter);
router.use(adminUsersRouter);
router.use(adminAuditTrailRouter);
router.use(adminRoleManagementRouter);
router.use(adminDataMasterRouter);
router.use(adminMasterManualRouter);
router.use(adminKeamananAkunRouter);
router.use(notifikasiR28Router);
router.use(jatuhTempoR28Router);
router.use(paketRouter);

export default router;
