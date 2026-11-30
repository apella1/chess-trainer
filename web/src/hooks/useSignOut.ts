import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { logout } from "@/api/auth";
import { selectPlayer } from "@/hooks/usePlayer";
import { rememberSignedIn } from "@/lib/auth";

/** Signing out ends the session on the server and forgets everything cached for this account. */
export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      selectPlayer(null);
      rememberSignedIn(false);
      queryClient.clear();
      navigate("/login", { replace: true });
    },
  });
}
