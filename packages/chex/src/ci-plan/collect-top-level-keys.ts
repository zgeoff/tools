const keyPattern = /^(?<key>"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"][^#]*?)[ \t]*:(?:[ \t]|$)/u;

export function collectTopLevelKeys(text: string): string[] {
  return text.split(/\r?\n/u).flatMap((line) => {
    const rawKey = keyPattern.exec(line)?.groups?.['key'];

    return rawKey === undefined ? [] : [decodeKey(rawKey)];
  });
}

function decodeKey(rawKey: string): string {
  if (!rawKey.startsWith('"') && !rawKey.startsWith("'")) {
    return rawKey;
  }

  try {
    const parsed: unknown = Bun.YAML.parse(`${rawKey}: 0`);

    return typeof parsed === 'object' && parsed !== null
      ? (Object.keys(parsed)[0] ?? rawKey)
      : rawKey;
  } catch {
    return rawKey;
  }
}
