import { getJson } from "@/api/http";
import type { StatusResponse } from "@/types/status";

/** Public: health only, no user data (AGENTS rule 15). */
export const fetchStatus = () => getJson<StatusResponse>("/api/status", "Status endpoint failed");
