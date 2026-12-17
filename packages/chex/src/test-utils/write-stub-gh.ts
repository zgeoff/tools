import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface StubGhOptions {
  // What `gh pr view --json` prints.
  readonly view?: string;

  // The exit code of every gh call but `pr view`.
  readonly exitCode?: number;
}

export interface StubGh {
  // The folder to put first on PATH.
  readonly binFolder: string;

  // The env variables the stub reads.
  readonly env: Readonly<Record<string, string>>;

  // The arguments of each call, in order.
  readonly readCalls: () => Promise<readonly (readonly string[])[]>;

  // What the last call that read standard input got.
  readonly readStdin: () => Promise<string>;
}

const script = `#!/bin/sh
{ for argument in "$@"; do printf '%s\\037' "$argument"; done; printf '\\n'; } >> "$GH_STUB_FOLDER/calls"
if [ "$1" = pr ] && [ "$2" = view ]; then
  cat "$GH_STUB_FOLDER/view.json"
  exit 0
fi
case " $* " in
  *" - "*|*" /dev/stdin "*) cat > "$GH_STUB_FOLDER/stdin" ;;
esac
echo "https://github.com/example/repo/pull/7"
echo "a note on stderr" >&2
exit "$(cat "$GH_STUB_FOLDER/exit-code")"
`;

// Writes a stand-in gh program that records its arguments and never calls GitHub.
export async function writeStubGh(
  folder: string,
  options: Readonly<StubGhOptions> = {},
): Promise<StubGh> {
  const binFolder = join(folder, 'bin');

  await mkdir(binFolder, { recursive: true });
  await writeFile(join(binFolder, 'gh'), script);
  await chmod(join(binFolder, 'gh'), 0o755);
  await writeFile(join(folder, 'view.json'), options.view ?? '{}');
  await writeFile(join(folder, 'exit-code'), String(options.exitCode ?? 0));
  await writeFile(join(folder, 'calls'), '');

  return {
    binFolder,
    env: { GH_STUB_FOLDER: folder },
    readCalls: async () => {
      const text = await readFile(join(folder, 'calls'), 'utf8');

      return text
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => line.split('\u001F').slice(0, -1));
    },
    readStdin: () => readFile(join(folder, 'stdin'), 'utf8'),
  };
}
