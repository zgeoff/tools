// The help of a field that takes JSON text says so.
export function formatJSONDescription(description: string | undefined): string {
  return description === undefined ? 'JSON text' : `${description} (JSON text)`;
}
