/** @param {unknown} input */
function normalizeLoginId(input) {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!value || value.length > 254) return null;
  if (value.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value.toLowerCase() : null;
  }
  const number = value.replace(/[ ().-]/g, "");
  const phone = number.startsWith("0") ? "+84" + number.slice(1) : number;
  if (phone.startsWith("+84")) {
    return /^\+84(?:[35789]\d{8}|2\d{9})$/.test(phone) ? phone : null;
  }
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

module.exports = { normalizeLoginId };
