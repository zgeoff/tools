import { join } from 'node:path';
import { probeScriptKind } from '../shell/probe-script-kind.ts';
import { readFileHead } from '../shell/read-file-head.ts';

// ShellCheck refuses zsh.
const lintedScripts = { extensions: ['.sh'], interpreters: ['sh', 'bash', 'dash', 'ksh'] };

export function readShellScripts(cwd: string, paths: readonly string[]): string[] {
  return paths.filter((path) =>
    probeScriptKind(path, () => readFileHead(join(cwd, path)), lintedScripts),
  );
}
