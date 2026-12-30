const msPerDay = 86_400_000;

// The first UTC date on which the release is past the gate for the whole day, since the expiry
// prune drops an exclude on that date, at whatever hour audit-fix runs.
export function buildGateDate(publishedAt: string, gateSeconds: number): string {
  const passesGateAtMs = Date.parse(publishedAt) + gateSeconds * 1000;

  return new Date(Math.ceil(passesGateAtMs / msPerDay) * msPerDay).toISOString().slice(0, 10);
}
