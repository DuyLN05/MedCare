import { createContext, useContext } from "react";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { readKV, writeKV } from "./local";
import { ident } from "./model";

export type Session = {
  kind: "account" | "device";
  assistant?:boolean;
  doctorId?:string|null;
  id: string;
  name: string;
  email: string;
  phone?: string;
  token: string;
  expiresAt: number;
};
export const authKey = "auth.current.v1";
export const scoped = (s: Session, key: string) =>
  s.kind === "device" ? key : "account." + s.id + "." + key;
export async function savedSession(): Promise<Session | null> {
  const raw = await readKV(authKey);
  if (!raw) return null;
  const s = JSON.parse(raw) as Session | null;
  return s &&
    s.expiresAt > Date.now() &&
    typeof s.token === "string" &&
    (s.kind === "device" || s.kind === "account")
    ? s
    : null;
}
export async function deviceSession(): Promise<Session> {
  let token = await readKV("session");
  if (!token) {
    token = ident(32);
    await writeKV("session", token);
  }
  return {
    kind: "device",
    id: "device",
    name: "Nguyễn Minh Anh",
    email: "",
    token,
    expiresAt: Number.MAX_SAFE_INTEGER,
  };
}
export class ApiFailure extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export function apiOrigin() {
  const host = Constants.expoConfig?.hostUri;
  return Platform.OS === "web" ? "" : Constants.expoConfig?.extra?.demoApiOrigin || process.env.EXPO_PUBLIC_API_URL || (host ? "http://" + host : undefined);
}
export async function request<T>(
  path: string,
  method: string,
  data?: unknown,
  token?: string,
): Promise<T> {
  const base = apiOrigin();
  if (base === undefined)
    throw new Error("Bản cài đặt này chưa cấu hình máy chủ.");
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(base.replace(/\/$/, "") + "/api/" + path, {
      method,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ApiFailure(
        body?.error || "Máy chủ chưa thể xử lý yêu cầu.",
        response.status,
      );
    }
    return await response.json();
  } catch (e) {
    if (
      e instanceof TypeError ||
      (e instanceof Error && e.name === "AbortError")
    )
      throw new Error(
        "Chưa kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.",
      );
    throw e;
  } finally {
    clearTimeout(timeout);
  }
}
export const AccountContext = createContext<{
  session: Session;
  signOut: () => Promise<void>;
  expired: () => void;
} | null>(null);
export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error("Cần đăng nhập.");
  return value;
}
