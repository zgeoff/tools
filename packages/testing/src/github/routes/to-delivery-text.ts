// The JSON of a delivery, with its id written digit for digit: a number can't hold one above 2^53.
export function toDeliveryText(id: string, delivery: object): string {
  return `{"id":${id},${JSON.stringify(delivery).slice(1)}`;
}

export function answerDeliveryJSON(
  text: string,
  headers: Readonly<Record<string, string>> = {},
): Response {
  return new Response(text, {
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}
