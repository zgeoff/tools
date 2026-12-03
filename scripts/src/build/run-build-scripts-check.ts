import { collectBuildScriptFaults } from './collect-build-script-faults.ts';

export interface BuildScriptsCheckOptions {
  readonly readText: (path: string) => Promise<string>;

  readonly writeOutput: (text: string) => void;

  readonly writeError: (text: string) => void;
}

// Returns the exit code: 0 with no fault, 1 with a fault, 2 when a file cannot be read.
export async function runBuildScriptsCheck(options: BuildScriptsCheckOptions): Promise<number> {
  try {
    const [manifestText, lefthookText] = await Promise.all([
      options.readText('package.json'),
      options.readText('lefthook.yml'),
    ]);

    const faults = collectBuildScriptFaults({
      manifest: JSON.parse(manifestText),
      lefthook: Bun.YAML.parse(lefthookText),
    });

    for (const fault of faults) {
      options.writeOutput(`build-scripts: ${fault}\n`);
    }

    return faults.length === 0 ? 0 : 1;
  } catch (error) {
    options.writeError(
      `build-scripts: ${error instanceof Error ? error.message : String(error)}\n`,
    );

    return 2;
  }
}

async function runCLI(): Promise<void> {
  process.exitCode = await runBuildScriptsCheck({
    readText: (path) => Bun.file(path).text(),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}

if (import.meta.main) {
  await runCLI();
}
