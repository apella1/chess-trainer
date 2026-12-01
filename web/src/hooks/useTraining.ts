import { useQuery } from "@tanstack/react-query";
import { fetchCourse, fetchCourses, fetchMasterGames, fetchThemePractice, fetchThemes, fetchTrainingToday } from "@/api/training";

/** Query keys of the training ground; attempts invalidate ["training"] so progress refreshes. */
export const TRAINING_KEY = ["training"] as const;

export const useTrainingToday = () => useQuery({ queryKey: [...TRAINING_KEY, "today"], queryFn: fetchTrainingToday });

export const useCourses = () => useQuery({ queryKey: [...TRAINING_KEY, "courses"], queryFn: fetchCourses });

export const useCourse = (courseId: string) =>
  useQuery({ queryKey: [...TRAINING_KEY, "course", courseId], queryFn: () => fetchCourse(courseId) });

export const useThemes = () => useQuery({ queryKey: [...TRAINING_KEY, "themes"], queryFn: fetchThemes });

/** One batch of a theme's puzzles. Kept while solving; the page refetches it for the next batch. */
export const useThemePractice = (themeId: string) =>
  useQuery({
    queryKey: [...TRAINING_KEY, "theme", themeId],
    queryFn: () => fetchThemePractice(themeId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

/** Master games; refreshed while one is still being analyzed. */
export const useMasterGames = () =>
  useQuery({ queryKey: [...TRAINING_KEY, "master-games"], queryFn: fetchMasterGames });
