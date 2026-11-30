import { apiRequest } from "../../../auth/client";
import { balaiRowsToLocations, type BalaiGeographyAdapter } from "./adapter";

/** Balai office points from GET /balai (columns lat/lon, migration balai_lokasi_kantor). */
export const serverBalaiGeography: BalaiGeographyAdapter = {
  available: true,
  async load(signal) {
    const result = await apiRequest<{ data: unknown }>("/balai", { signal });
    return balaiRowsToLocations(result?.data);
  },
};
