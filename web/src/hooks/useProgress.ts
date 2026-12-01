import { useQuery } from "@tanstack/react-query";
import { fetchProgress, fetchRecommendations } from "@/api/progress";

export const PROGRESS_KEY = ["progress"] as const;

export const useProgress = () => useQuery({ queryKey: [...PROGRESS_KEY, "report"], queryFn: fetchProgress });

export const useRecommendations = () => useQuery({ queryKey: [...PROGRESS_KEY, "recommendations"], queryFn: fetchRecommendations });
