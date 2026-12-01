import { getJson } from "@/api/http";
import type { Course, CourseSummary, MasterGame, ThemeCatalogue, ThemePractice, TrainingToday } from "@/types/training";

export const fetchTrainingToday = () => getJson<TrainingToday>("/api/training/today", "Failed to load today's training");

export const fetchCourses = () => getJson<CourseSummary[]>("/api/training/courses", "Failed to load the courses");

export const fetchCourse = (courseId: string) =>
  getJson<Course>(`/api/training/courses/${encodeURIComponent(courseId)}`, "Failed to load the course");

export const fetchThemes = () => getJson<ThemeCatalogue>("/api/training/themes", "Failed to load the themes");

export const fetchThemePractice = (themeId: string) =>
  getJson<ThemePractice>(`/api/training/themes/${encodeURIComponent(themeId)}/puzzles`, "Failed to load the theme's puzzles");

export const fetchMasterGames = () => getJson<MasterGame[]>("/api/training/master-games", "Failed to load the master games");
