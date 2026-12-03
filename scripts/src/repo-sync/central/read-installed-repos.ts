import { z } from 'zod';
import { createAppClient } from './create-app-client.ts';
import { createGitHubClient, readPages, sendJSON } from './github-client.ts';
import type { TokenMinter } from './types.ts';

const installationSchema = z.object({ id: z.number() });
const installationsSchema = z.array(installationSchema);
const tokenSchema = z.object({ token: z.string() });
const repositorySchema = z.object({ full_name: z.string() });
const repositoriesSchema = z.object({ repositories: z.array(repositorySchema) });

// The full names of every repo that the App is installed on, whatever its state.
export async function readInstalledRepos(minter: Readonly<TokenMinter>): Promise<string[]> {
  const app = createAppClient(minter);

  const installations = await readPages(app, {
    path: '/app/installations',
    schema: installationsSchema,
    pickItems: (page) => page,
  });

  const names: string[] = [];

  for (const installation of installations) {
    const minted = await sendJSON(
      app,
      {
        method: 'POST',
        path: `/app/installations/${installation.id}/access_tokens`,
        body: { permissions: { metadata: 'read' } },
      },
      tokenSchema,
    );

    const client = createGitHubClient({ token: minted.token, fetch: minter.fetch });

    const repos = await readPages(client, {
      path: '/installation/repositories',
      schema: repositoriesSchema,
      pickItems: (page) => page.repositories.map((repo) => repo.full_name),
    });

    names.push(...repos);
  }

  return names.toSorted();
}
