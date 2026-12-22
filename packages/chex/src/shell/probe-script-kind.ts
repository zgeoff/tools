// What marks a file as a script: the end of its name, or the interpreter its shebang line runs
export interface ScriptKind {
  // in lowercase, such as `.sh`
  readonly extensions: readonly string[];

  // each as a plain word, such as `bash`
  readonly interpreters: readonly string[];
}

// A name of the kind settles it with no read.
export function probeScriptKind(path: string, readHead: () => string, kind: ScriptKind): boolean {
  const name = path.toLowerCase();

  if (kind.extensions.some((extension) => name.endsWith(extension))) {
    return true;
  }

  // env takes options and assignments before the interpreter's name.
  const shebang = new RegExp(
    String.raw`^#![ \t]*(?:\S*\/)?(?:env[ \t]+(?:(?:-S[ \t]*|-[uC][ \t]+\S+[ \t]+|-\S+[ \t]+|\w+=\S*[ \t]+))*(?:\S*\/)?)?(?:${kind.interpreters.join('|')})(?=\s|$)`,
    'u',
  );

  return shebang.test(readHead());
}
