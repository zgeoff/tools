// A blob as the raw media type answers it.
export function answerBlobBytes(bytes: Uint8Array): Response {
  return new Response(Buffer.from(bytes), {
    headers: { 'content-type': 'application/vnd.github.raw+json; charset=utf-8' },
  });
}
