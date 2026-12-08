export function toFlagName(rawName: string): string {
  return rawName.replace(/^-+/v, '');
}
