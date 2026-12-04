import Constants from "expo-constants";
import { Platform } from "react-native";
import { readKV, writeKV } from "./local";
import { ident } from "./model";
let tokenPromise: Promise<string> | undefined;
function deviceToken() {
  return (tokenPromise ??= (async () => {
    const saved = await readKV("session");
    if (saved) return saved;
    const token = ident(32);
    await writeKV("session", token);
    return token;
  })().catch((e) => {
    tokenPromise = undefined;
    throw e;
  }));
}
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const host = Constants.expoConfig?.hostUri;
  const base =
    Platform.OS === "web"
      ? ""
      : process.env.EXPO_PUBLIC_API_URL ||
        (host ? "http://" + host : undefined);
  if (base === undefined)
    throw new Error("Bản cài đặt này chưa cấu hình máy chủ đặt lịch.");
  const token = await deviceToken(),
    controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 9000);
  try {
    const send = (route: string, verb: string, payload?: unknown) =>
      fetch(base.replace(/\/$/, "") + "/api/" + route, {
        method: verb,
        signal: controller.signal,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });
    let result = await send(path, method, data);
    if (result.status === 401 && path !== "session") {
      const session = await send("session", "POST");
      if (session.ok) result = await send(path, method, data);
    }
    if (!result.ok) {
      const payload = await result.json();
      throw new Error(payload.error || "Máy chủ chưa thể xử lý yêu cầu.");
    }
    return await result.json();
  } catch (e) {
    if (
      e instanceof TypeError ||
      (e instanceof Error && e.name === "AbortError")
    )
      throw new Error("Chưa kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
