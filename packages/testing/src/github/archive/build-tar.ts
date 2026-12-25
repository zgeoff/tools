export type TarEntry =
  | {
      readonly kind: 'file';
      readonly path: string;
      readonly content: Uint8Array;
      readonly isExecutable: boolean;
    }
  | { readonly kind: 'folder'; readonly path: string }
  | { readonly kind: 'symlink'; readonly path: string; readonly target: string };

const blockBytes = 512;

// A tar of the entries, with a pax header before an entry whose path or link target is too long for
// its own. Modes are those that git archive writes.
export function buildTar(entries: readonly TarEntry[], modifiedAtSeconds: number): Uint8Array {
  const blocks = entries.flatMap((entry) => buildEntry(entry, modifiedAtSeconds));

  // Two empty blocks end an archive.
  return Buffer.concat([...blocks, new Uint8Array(blockBytes * 2)]);
}

// The name and link name fields of a header hold this many bytes.
const nameBytes = 100;

const encoder = new TextEncoder();

function buildEntry(entry: TarEntry, modifiedAtSeconds: number): Uint8Array[] {
  const content = entry.kind === 'file' ? entry.content : new Uint8Array();
  const path = entry.kind === 'folder' ? `${entry.path}/` : entry.path;
  const target = entry.kind === 'symlink' ? entry.target : '';

  const header = {
    path,
    ...pickTypeAndMode(entry),
    size: content.length,
    target,
    modifiedAtSeconds,
  };

  const records = [
    ...(encoder.encode(path).length > nameBytes ? [buildPaxRecord('path', path)] : []),
    ...(encoder.encode(target).length > nameBytes ? [buildPaxRecord('linkpath', target)] : []),
  ].join('');

  const extended = encoder.encode(records);

  const pax =
    extended.length === 0
      ? []
      : [
          buildHeader({
            path: 'PaxHeader',
            mode: 0o664,
            type: 'x',
            size: extended.length,
            target: '',
            modifiedAtSeconds,
          }),
          padToBlock(extended),
        ];

  return [...pax, buildHeader(header), padToBlock(content)];
}

interface Header {
  readonly path: string;
  readonly mode: number;
  readonly type: '0' | '2' | '5' | 'x';
  readonly size: number;
  readonly target: string;
  readonly modifiedAtSeconds: number;
}

function pickTypeAndMode(entry: TarEntry): Pick<Header, 'type' | 'mode'> {
  if (entry.kind === 'folder') {
    return { type: '5', mode: 0o775 };
  }

  if (entry.kind === 'symlink') {
    return { type: '2', mode: 0o777 };
  }

  return { type: '0', mode: entry.isExecutable ? 0o775 : 0o664 };
}

// "<length> <key>=<value>\n", where the length counts its own digits.
function buildPaxRecord(key: string, value: string): string {
  const rest = ` ${key}=${value}\n`;
  const restBytes = encoder.encode(rest).length;
  let length = restBytes;

  while (length !== restBytes + String(length).length) {
    length = restBytes + String(length).length;
  }

  return `${length}${rest}`;
}

// A ustar header. A text field that is too long is cut, and the pax header holds it whole.
function buildHeader(header: Header): Uint8Array {
  const block = new Uint8Array(blockBytes);

  const fillText = (offset: number, length: number, text: string) => {
    block.set(encoder.encode(text).subarray(0, length), offset);
  };

  // An octal number that fills the field but for its closing NUL.
  const fillNumber = (offset: number, length: number, value: number) => {
    fillText(offset, length, value.toString(8).padStart(length - 1, '0'));
  };

  fillText(0, nameBytes, header.path);
  fillNumber(100, 8, header.mode);
  fillNumber(108, 8, 0);
  fillNumber(116, 8, 0);
  fillNumber(124, 12, header.size);
  fillNumber(136, 12, header.modifiedAtSeconds);
  fillText(156, 1, header.type);
  fillText(157, nameBytes, header.target);

  // The magic, whose NUL the empty block holds, and the version.
  fillText(257, 5, 'ustar');
  fillText(263, 2, '00');
  fillText(265, 32, 'root');
  fillText(297, 32, 'root');

  // The checksum counts its own field as spaces.
  fillText(148, 8, ' '.repeat(8));

  const sum = block.reduce((total, byte) => total + byte, 0);

  fillText(148, 8, `${sum.toString(8).padStart(6, '0')}\0 `);

  return block;
}

function padToBlock(content: Uint8Array): Uint8Array {
  const block = new Uint8Array(Math.ceil(content.length / blockBytes) * blockBytes);

  block.set(content);

  return block;
}
