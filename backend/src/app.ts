import express, { type Express } from "express";
import cors from "cors";
import { errorHandler } from "./middleware/error";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { forgetReviewQueue } from "./services/review-queue";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173" }));
// R28 audit levels keep every sample unit and decision snapshot (simpan_audit_r28 caps one level at 1 MB);
// an R28 correction case keeps its execution result and evidence (simpan_koreksi_r28 caps a case at 256 KB).
const auditLevelBody = express.json({ limit: "1mb" });
const correctionCaseBody = express.json({ limit: "512kb" });
// One Tahap 3B period or Tahap 4 submission carries the source forms of every survey (about 170 KB for 8 surveys;
// the RPCs cap the answers at 256 KB), and a berita acara may hold 400 KB (ba-r28.ts).
const allSurveyFormsBody = express.json({ limit: "512kb" });
// A 2 MB CSV grows when it is quoted inside JSON; the route checks the real 2 MB limit.
const csvImportBody = express.json({ limit: "5mb" });
const defaultBody = express.json({ limit: "100kb" });
app.use((req, res, next) =>
  (req.method === "PUT" && /^\/api\/paket\/\d+\/tahap5-r28\/[123]$/.test(req.path) ? auditLevelBody
    : req.method === "PUT" && /^\/api\/paket\/\d+\/koreksi-r28\/[^/]+$/.test(req.path) ? correctionCaseBody
    : req.method === "PUT" && /^\/api\/paket\/\d+\/(tahap3b-r28\/periode\/\d+|tahap4-r28|ba)$/.test(req.path) ? allSurveyFormsBody
    : req.method === "POST" && /^\/api\/paket\/\d+\/impor-csv-r28$/.test(req.path) ? csvImportBody
    : defaultBody)(req, res, next));
app.use(express.urlencoded({ extended: true }));

// Any write by a user may change their review queue; drop their cached copy before handling it.
app.use("/api", (req, _res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? "");
    if (bearer) forgetReviewQueue(bearer[1]);
  }
  next();
});
app.use("/api", router);

app.use(errorHandler);

export default app;
