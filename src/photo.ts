import { File, Paths } from "expo-file-system";
export function removePickerCopy(uri: string) {
  const cache = Paths.cache.uri.replace(/\/$/, "") + "/";
  if (
    !uri.startsWith(cache) ||
    !uri.slice(cache.length).startsWith("ImagePicker/")
  )
    return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    /* The OS also clears picker cache files. */
  }
}
