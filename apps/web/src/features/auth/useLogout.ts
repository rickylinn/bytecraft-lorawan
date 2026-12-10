import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, setCsrfToken } from "@/lib/api";

/** Ends the server session and drops every cached query for this identity. */
export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api("/api/v1/auth/logout", { method: "POST" }),
    onSettled: () => {
      setCsrfToken(undefined);
      queryClient.clear();
      void navigate("/login", { replace: true });
    },
  });
}
