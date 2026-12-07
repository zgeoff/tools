export function formatJSONDescription(description: string | undefined): string {
  return description === undefined ? 'JSON text' : `${description} (JSON text)`;
}
