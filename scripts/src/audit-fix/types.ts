export type Severity = 'low' | 'moderate' | 'high' | 'critical';

// Lowest first, so an index compares two severities.
export const severities: readonly Severity[] = ['low', 'moderate', 'high', 'critical'];

export interface Advisory {
  readonly id: number;
  readonly url: string;
  readonly title: string;
  readonly severity: Severity;
  readonly vulnerable_versions: string;
}

// `bun audit --json` lists the advisories that --ignore and --audit-level
// leave out of the exit code.
export type AuditReport = Readonly<Record<string, readonly Advisory[]>>;

export interface FixedPackage {
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly newerThanMinimumReleaseAge: boolean;
}

export interface BlockedPackage {
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly blockers: readonly { readonly dependent: string; readonly range: string }[];
}

export interface UnfixablePackage {
  readonly name: string;
}

export interface FixPlan {
  readonly fixes: readonly FixedPackage[];
  readonly blocked: readonly BlockedPackage[];
  readonly unfixable: readonly UnfixablePackage[];
}

// A range that bun could not resolve because minimumReleaseAge blocked every matching version.
export interface ReleaseAgeBlock {
  readonly name: string;
  readonly range: string;
  readonly gateSeconds: number;
}

export interface PackageReleases {
  readonly versions: readonly string[];
  readonly deprecated: readonly string[];
  readonly distTags: Readonly<Record<string, string>>;
  readonly publishedAt: Readonly<Record<string, string>>;
}

interface ReleaseAgeExcludeBase {
  readonly name: string;
  readonly version: string;

  readonly publishedOn: string;

  readonly agesPastGateOn: string;
}

// A fix is a release that patches advisories; a dependency is a release that a fix needs, which
// the gate blocked while bun resolved the fix; a first-party package stays excluded for good, as
// the dependency-gates check requires.
export type ReleaseAgeExclude =
  | (ReleaseAgeExcludeBase & { readonly kind: 'fix'; readonly advisories: readonly string[] })
  | (ReleaseAgeExcludeBase & { readonly kind: 'dependency'; readonly range: string })
  | { readonly kind: 'first-party'; readonly name: string };

// A blocked package's release lookup: its releases, or the registry's HTTP status when it had none.
export type PackageReleasesRead =
  | { readonly status: 'found'; readonly releases: PackageReleases }
  | { readonly status: 'failed'; readonly httpStatus: number };

export interface AuditIgnore {
  readonly package: string;
  readonly reason: string;

  readonly expires: string;
}

// An advisory ID is its GHSA ID, or bun's numeric ID when the advisory has none.
export type AuditIgnores = Readonly<Record<string, AuditIgnore>>;
