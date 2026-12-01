import { getJson } from "@/api/http";
import type { ProgressReport, Recommendations } from "@/types/progress";

/** Progress of the signed-in account's own player (ADR 0026); no player parameter. */
export const fetchProgress = () => getJson<ProgressReport>("/api/progress", "Failed to load your progress");

export const fetchRecommendations = () => getJson<Recommendations>("/api/progress/recommendations", "Failed to load recommendations");
