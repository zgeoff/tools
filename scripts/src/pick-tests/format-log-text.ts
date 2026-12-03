// Replaces each control character and each Unicode line break with an escape, so text from
// outside, such as a file name, stays on one log line and cannot start a workflow command.
export function formatLogText(text: string): string {
  return Array.from(text, (character) => {
    const code = character.codePointAt(0) ?? 0;

    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      return `\\x${code.toString(16).padStart(2, '0')}`;
    }

    if (code === 0x20_28 || code === 0x20_29) {
      return `\\u${code.toString(16)}`;
    }

    return character;
  }).join('');
}
