import type { ShellScript } from './types.ts';

// One line for each script that no allowed path names, then one for each allowed path that names no
// script. A path matches only itself, so a folder or a glob lets no script in.
export function collectShellScriptFaults(
  scripts: readonly ShellScript[],
  allowed: readonly string[],
): string[] {
  const unlisted = scripts.filter((script) => !allowed.includes(script.path));
  const stale = allowed.filter((path) => !scripts.some((script) => script.path === path));

  return [
    ...unlisted.map(
      (script) =>
        `${script.path} is a shell script, which shellScripts.allowed in chex.config.ts leaves out. ${script.isBats ? 'Write it as a bun test' : 'Write it in TypeScript run by Bun'}, or add its path to shellScripts.allowed in chex.config.ts with the reason it must stay a shell script.`,
    ),
    ...stale.map(
      (path) =>
        `shellScripts.allowed in chex.config.ts lists ${path}, which names no tracked shell script. Delete the entry, or fix its path: each entry names one file, never a folder or a glob.`,
    ),
  ];
}
