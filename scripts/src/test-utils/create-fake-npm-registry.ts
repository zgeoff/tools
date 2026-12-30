import { HttpResponse, http } from 'msw';

export interface FakeNpmPackage {
  // Each version's publish time.
  readonly time: Readonly<Record<string, string>>;
  readonly deprecated?: readonly string[];
  readonly distTags?: Readonly<Record<string, string>>;
}

export const fakeNpmRegistryURL = 'https://registry.npmjs.org';

// The npm registry's package metadata route, which answers a seeded package with its manifest and
// any other with a 404, through msw handlers or a request handler for a local server.
export function createFakeNpmRegistry() {
  const packages = new Map<string, FakeNpmPackage>();

  const respond = (encodedName: string): Response => {
    const entry = packages.get(decodeURIComponent(encodedName));

    if (entry === undefined) {
      return Response.json({ error: 'Not found' }, { status: 404 });
    }

    return Response.json({
      'dist-tags': entry.distTags ?? {},
      versions: Object.fromEntries(
        Object.keys(entry.time).map((version) => [
          version,
          entry.deprecated?.includes(version) === true ? { deprecated: 'deprecated' } : {},
        ]),
      ),
      time: entry.time,
    });
  };

  return {
    handlers: [
      http.get(`${fakeNpmRegistryURL}/:name`, (info) => {
        const response = respond(String(info.params['name']));

        return new HttpResponse(response.body, { status: response.status });
      }),
    ],
    fetch: (request: Request): Response => respond(new URL(request.url).pathname.slice(1)),
    seed: (name: string, entry: FakeNpmPackage): void => {
      packages.set(name, entry);
    },
  };
}
