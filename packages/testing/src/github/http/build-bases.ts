export interface Bases {
  // The path of the API's address, such as /api/v3, or nothing.
  readonly prefix: string;

  // Where html_url fields point.
  readonly htmlBase: string;

  // Where raw file downloads are.
  readonly rawBase: string;
}

// The web and raw hosts that go with an API address: github.com's, or those of a GitHub
// Enterprise host, whose API is below /api/v3.
export function buildBases(apiURL: URL): Bases {
  const prefix = apiURL.pathname.replace(/\/+$/u, '');

  if (prefix === '') {
    return {
      prefix,
      htmlBase: `${apiURL.protocol}//${apiURL.host.replace(/^api\./u, '')}`,
      rawBase: 'https://raw.githubusercontent.com',
    };
  }

  return { prefix, htmlBase: apiURL.origin, rawBase: `${apiURL.origin}/raw` };
}
