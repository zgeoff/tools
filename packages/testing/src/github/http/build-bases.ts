export interface Bases {
  // The path of the API's address, such as /api/v3, or nothing.
  readonly prefix: string;

  // The path of the GraphQL endpoint, which on a GitHub Enterprise host is not below /api/v3.
  readonly graphqlPath: string;

  // Where html_url fields point.
  readonly htmlBase: string;

  // Where raw file downloads are.
  readonly rawBase: string;

  // Where source archive downloads are.
  readonly codeloadBase: string;
}

// The web, raw and archive hosts that go with an API address: github.com's, or those of a GitHub
// Enterprise host, whose API is below /api/v3.
export function buildBases(apiURL: URL): Bases {
  const prefix = apiURL.pathname.replace(/\/+$/u, '');

  if (prefix === '') {
    return {
      prefix,
      graphqlPath: '/graphql',
      htmlBase: `${apiURL.protocol}//${apiURL.host.replace(/^api\./u, '')}`,
      rawBase: 'https://raw.githubusercontent.com',
      codeloadBase: 'https://codeload.github.com',
    };
  }

  const graphqlPath = `${prefix.replace(/\/v3$/u, '')}/graphql`;

  return {
    prefix,
    graphqlPath,
    htmlBase: apiURL.origin,
    rawBase: `${apiURL.origin}/raw`,
    codeloadBase: `${apiURL.origin}/_codeload`,
  };
}
