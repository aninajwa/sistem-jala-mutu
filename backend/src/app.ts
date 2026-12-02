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
app.use(express.json({ limit: "100kb" }));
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
