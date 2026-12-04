import { useCallback } from "react";
import { ApiFailure, request, useAccount } from "./session";
export function useApi() {
  const { session, expired } = useAccount();
  return useCallback(
    async function api<T>(
      path: string,
      method = "GET",
      data?: unknown,
    ): Promise<T> {
      try {
        return await request<T>(path, method, data, session.token);
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 401) {
          if (session.kind === "account") {
            expired();
            throw e;
          }
          if (path !== "session") {
            await request("session", "POST", undefined, session.token);
            return request<T>(path, method, data, session.token);
          }
        }
        throw e;
      }
    },
    [session, expired],
  );
}
