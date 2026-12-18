/** Case-insensitive lookup with a trimmed key. Returns the key that matched. */
export function lookupValue(
  values: Record<string, string>,
  name: string,
): { value: string; column: string } | undefined {
  if (Object.prototype.hasOwnProperty.call(values, name)) {
    return { value: values[name] ?? '', column: name };
  }

  const wanted = name.trim().toLowerCase();
  for (const key of Object.keys(values)) {
    if (key.trim().toLowerCase() === wanted) return { value: values[key] ?? '', column: key };
  }
  return undefined;
}
