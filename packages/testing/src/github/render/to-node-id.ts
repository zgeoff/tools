// GitHub's node IDs are opaque: what matters is that one object keeps one.
export function toNodeID(type: string, id: string | number): string {
  return Buffer.from(`${type}:${id}`).toString('base64url');
}
