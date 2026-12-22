export interface BunScriptResult {
  readonly exitCode: number;
  readonly stdout: string;
}

// Runs the script in a Bun process of its own, which exits with 1 on an unhandled rejection.
export async function runBunScript(script: string): Promise<BunScriptResult> {
  const child = Bun.spawn([process.execPath, '-e', script], { stdout: 'pipe', stderr: 'ignore' });

  const [stdout, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);

  return { exitCode, stdout };
}
