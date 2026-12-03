import { z } from 'zod';
import { createAppClient } from './create-app-client.ts';
import { readJSON } from './github-client.ts';
import type { TokenMinter } from './types.ts';

const appSchema = z.object({ slug: z.string() });

// The slug of the App, whose bot writes the commits of a sync branch.
export async function readAppSlug(minter: Readonly<TokenMinter>): Promise<string> {
  const app = await readJSON(createAppClient(minter), '/app', appSchema);

  return app.slug;
}
