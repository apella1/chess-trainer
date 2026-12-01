import { getJson } from "@/api/http";
import type { ExplorerReport } from "@/types/explorer";

/** The rating-band opening explorer of the signed-in account's players (ADR 0030). */
export const fetchExplorer = () => getJson<ExplorerReport>("/api/explorer", "Failed to load the opening explorer");
