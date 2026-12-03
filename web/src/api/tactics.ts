import { getJson } from "@/api/http";
import type { TacticsRating } from "@/types/tactics";

/** The signed-in account's tactics ratings and their history (ADR 0034). */
export const fetchTacticsRating = () => getJson<TacticsRating>("/api/tactics/rating", "Failed to fetch your tactics rating");
