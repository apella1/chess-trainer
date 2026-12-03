import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createWeeklyReport,
  fetchDiagnosis,
  fetchTrends,
  fetchWeeklyReport,
  fetchWeeklyReports,
  markWeeklyReportSeen,
} from "@/api/diagnosis";
import { POLLING } from "@/lib/polling";

export const DIAGNOSIS_KEY = ["diagnosis"] as const;
export const WEEKLY_REPORTS_KEY = ["weekly-reports"] as const;

export const useDiagnosis = () => useQuery({ queryKey: [...DIAGNOSIS_KEY, "costs"], queryFn: fetchDiagnosis });

export const useTrends = () => useQuery({ queryKey: [...DIAGNOSIS_KEY, "trends"], queryFn: fetchTrends });

/** The account's reports; polled slowly so last week's report (and its notification) appears. */
export const useWeeklyReports = () =>
  useQuery({ queryKey: WEEKLY_REPORTS_KEY, queryFn: fetchWeeklyReports, refetchInterval: POLLING.WEEKLY_REPORTS });

export const useWeeklyReport = (id: string | null) =>
  useQuery({ queryKey: [...WEEKLY_REPORTS_KEY, id], queryFn: () => fetchWeeklyReport(id!), enabled: id !== null });

export function useCreateWeeklyReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createWeeklyReport,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: WEEKLY_REPORTS_KEY }),
  });
}

export function useMarkWeeklyReportSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markWeeklyReportSeen,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: WEEKLY_REPORTS_KEY }),
  });
}
