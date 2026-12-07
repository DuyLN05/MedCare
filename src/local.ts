import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import * as Auth from "expo-local-authentication";
import { demoRecords, HealthRecord, readVaultData } from "./model";

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;
function storage() {
  return (dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync("medcare.db");
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS kv (id TEXT PRIMARY KEY, value TEXT NOT NULL)",
    );
    return db;
  })().catch(error => {
    dbPromise = undefined;
    throw error;
  }));
}
async function raw(id: string) {
  return (
    (
      await (
        await storage()
      ).getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE id=?", id)
    )?.value ?? null
  );
}
let deviceKey: Promise<Crypto.AESEncryptionKey> | undefined;
function key() {
  return (deviceKey ??= (async () => {
    const saved = await SecureStore.getItemAsync("medcare.device.key");
    if (saved) return Crypto.AESEncryptionKey.import(saved, "base64");
    const fresh = await Crypto.AESEncryptionKey.generate();
    await SecureStore.setItemAsync(
      "medcare.device.key",
      await fresh.encoded("base64"),
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
    );
    return fresh;
  })().catch((e) => {
    deviceKey = undefined;
    throw e;
  }));
}
async function seal(value: string) {
  return (
    await Crypto.aesEncryptAsync(new TextEncoder().encode(value), await key())
  ).combined("base64");
}
async function unseal(value: string) {
  return new TextDecoder().decode(
    await Crypto.aesDecryptAsync(
      Crypto.AESSealedData.fromCombined(value),
      await key(),
    ),
  );
}
export async function readKV(id: string) {
  const value = await raw(id);
  return value === null ? null : unseal(value);
}
export async function writeKV(id: string, value: string) {
  await (
    await storage()
  ).runAsync("INSERT OR REPLACE INTO kv VALUES (?,?)", id, await seal(value));
}
export async function vaultExists(recordsKey: string) {
  return !!(await raw(recordsKey));
}
export async function authenticate() {
  if (!(await Auth.hasHardwareAsync()) || !(await Auth.isEnrolledAsync()))
    throw new Error(
      "Hãy đăng ký vân tay hoặc khuôn mặt trong cài đặt bảo mật của điện thoại, sau đó mở lại sổ y bạ.",
    );
  const result = await Auth.authenticateAsync({
    promptMessage: "Mở khóa sổ y bạ MedCare",
    cancelLabel: "Hủy",
    disableDeviceFallback: true,
    biometricsSecurityLevel: "strong",
  });
  if (!result.success)
    throw new Error("Chưa xác thực được sinh trắc học. Sổ y bạ vẫn đang khóa.");
}
export async function openVault(_pin: string, recordsKey: string) {
  await authenticate();
  let previous = await raw(recordsKey);
  const data = readVaultData(previous
    ? JSON.parse(await unseal(previous))
    : recordsKey === "records"
      ? demoRecords()
      : []);
  async function save(list: HealthRecord[], importedVisits = data.importedVisits) {
    const next = await seal(JSON.stringify({records:list, importedVisits})),
      db = await storage();
    const result =
      previous === null
        ? await db.runAsync(
            "INSERT OR IGNORE INTO kv VALUES (?,?)",
            recordsKey,
            next,
          )
        : await db.runAsync(
            "UPDATE kv SET value=? WHERE id=? AND value=?",
            next,
            recordsKey,
            previous,
          );
    if (!result.changes)
      throw new Error("Hồ sơ đã thay đổi. Hãy khóa và mở lại để tải bản mới.");
    previous = next;
    data.importedVisits = importedVisits;
  }
  if (previous === null) await save(data.records);
  return { records:data.records, get importedVisits() { return data.importedVisits; }, save };
}
