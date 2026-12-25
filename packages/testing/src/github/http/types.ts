import type { FakeState } from '../state/types.ts';
import type { AppRecord, FakePermissions, InstallationRecord, RepoRecord } from '../types.ts';

export type Caller =
  | { readonly kind: 'anonymous' }
  | { readonly kind: 'app'; readonly appID: number }
  | { readonly kind: 'user'; readonly login: string }
  | {
      readonly kind: 'installation';
      readonly installation: InstallationRecord;

      // The full names the token reaches.
      readonly repos: ReadonlySet<string>;
      readonly permissions: FakePermissions;
    };

export interface Call {
  readonly state: FakeState;
  readonly caller: Caller;
  readonly params: Readonly<Record<string, string>>;
  readonly url: URL;

  // Where url fields point: the origin the request came to, and the API's path prefix.
  readonly apiBase: string;

  // Where html_url fields point.
  readonly htmlBase: string;

  // Where raw file downloads are.
  readonly rawBase: string;

  // Where source archive downloads are.
  readonly codeloadBase: string;
  readonly headers: Headers;

  // The parsed JSON body, or null with none.
  readonly body: unknown;
}

export interface RepoCall extends Call {
  readonly repo: RepoRecord;
}

export interface AppCall extends Call {
  // The app whose JWT the request carries.
  readonly app: AppRecord;
}

export interface InstallationCall extends Call {
  readonly token: Extract<Caller, { kind: 'installation' }>;
}

export interface Permission {
  readonly name: string;

  // A second permission that opens the route just as well, at the same level.
  readonly orName?: string;
  readonly level: 'read' | 'write';
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RouteBase {
  readonly method: Method;

  // {name} matches one segment, {name+} the rest of the path, and {name*} the rest or nothing.
  readonly path: string;
}

// auth is what the route asks of its caller: the app's JWT, an installation token, or a permission
// on the repo the path names, from GitHub's table of permissions for GitHub Apps.
export type Route =
  | (RouteBase & {
      readonly auth: 'app';
      readonly answer: (call: AppCall) => Response;
    })
  | (RouteBase & {
      readonly auth: 'installation';
      readonly answer: (call: InstallationCall) => Response;
    })
  | (RouteBase & {
      readonly auth: Permission;

      // Refuses a caller with no token, even on a public repo.
      readonly needsToken?: boolean;

      // Lets in a request whose URL carries an archive token of the repo.
      readonly takesArchiveToken?: boolean;
      readonly answer: (call: RepoCall) => Response;
    });
