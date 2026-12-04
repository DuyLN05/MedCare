export function removePickerCopy(uri: string) {
  if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
}
