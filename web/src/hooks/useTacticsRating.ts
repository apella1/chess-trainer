import { useQuery } from "@tanstack/react-query";
import { fetchTacticsRating } from "@/api/tactics";

export const TACTICS_KEY = ["tactics-rating"] as const;

export const useTacticsRating = () => useQuery({ queryKey: TACTICS_KEY, queryFn: fetchTacticsRating });
