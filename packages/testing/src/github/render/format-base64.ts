// GitHub wraps base64 content at 60 characters.
export function formatBase64(bytes: Uint8Array): string {
  const encoded = Buffer.from(bytes).toString('base64');

  return (encoded.match(/.{1,60}/gu) ?? []).map((line) => `${line}\n`).join('');
}
