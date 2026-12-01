import { useQuery } from "@tanstack/react-query";
import { fetchExplorer } from "@/api/explorer";

export const useExplorer = () => useQuery({ queryKey: ["explorer"], queryFn: fetchExplorer });
