import { demoRecords, HealthRecord, readVaultData, VaultData } from "./model";
let opening: Promise<IDBDatabase> | undefined;
function storage() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("medcare-local", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(error => {
    opening = undefined;
    throw error;
  }));
}
export async function readKV(id: string): Promise<string | null> {
  const db = await storage();
  return new Promise((resolve, reject) => {
    const req = db.transaction("kv").objectStore("kv").get(id);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}
export async function writeKV(id: string, value: string) {
  const db = await storage();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
function toBase64(bytes: Uint8Array) {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 16384)
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
  return btoa(parts.join(""));
}
const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const unhex = (s: string) =>
  Uint8Array.from(s.match(/../g) ?? [], (v) => parseInt(v, 16));
export async function vaultExists(recordsKey: string) {
  return !!(await readKV(recordsKey));
}
export async function authenticate() {}
export async function openVault(pin: string, recordsKey: string) {
  if (!crypto.subtle)
    throw new Error(
      "Mở MedCare qua HTTPS hoặc localhost để dùng sổ y bạ bảo mật.",
    );
  if (!/^\d{6}$/.test(pin)) throw new Error("Nhập đủ 6 chữ số cho mã PIN.");
  let previous = await readKV(recordsKey);
  const data = previous ? JSON.parse(previous) : null;
  const salt = data
    ? unhex(data.salt)
    : crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  let content: VaultData;
  if (data) {
    try {
      content = readVaultData(JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: unhex(data.iv) },
            key,
            data.encoding === "base64"
              ? fromBase64(data.cipher)
              : unhex(data.cipher),
          ),
        ),
      ));
    } catch {
      throw new Error("Mã PIN chưa đúng hoặc dữ liệu không đọc được.");
    }
  } else content = readVaultData(recordsKey === "records" ? demoRecords() : []);
  async function save(list: HealthRecord[], importedVisits = content.importedVisits) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(JSON.stringify({records:list, importedVisits})),
      ),
    );
    const next = JSON.stringify({
      salt: hex(salt),
      iv: hex(iv),
      encoding: "base64",
      cipher: toBase64(cipher),
    });
    const db = await storage();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite"),
        store = tx.objectStore("kv"),
        get = store.get(recordsKey);
      get.onsuccess = () => {
        if ((get.result ?? null) !== previous) tx.abort();
        else store.put(next, recordsKey);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(
          new Error(
            "Phiên khác đã thay đổi hồ sơ. Hãy khóa và mở lại sổ y bạ.",
          ),
        );
      tx.onerror = () => reject(tx.error);
    });
    previous = next;
    content.importedVisits = importedVisits;
  }
  if (previous === null) await save(content.records);
  return { records:content.records, get importedVisits() { return content.importedVisits; }, save };
}
