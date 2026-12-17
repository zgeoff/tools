// What a gh command names with -R or --repo: nothing, a value written out, or a value that the
// shell fills in, which the hook cannot read.
export type GhRepoFlag =
  | { readonly kind: 'none' }
  | { readonly kind: 'named'; readonly repo: string }
  | { readonly kind: 'unknown' };

export interface GhPrCommand {
  readonly subcommand: 'create' | 'edit';

  // The folder the command runs in, or null when the hook cannot tell.
  readonly folder: string | null;

  readonly repo: GhRepoFlag;

  // Whether the command sets a title or a body.
  readonly setsText: boolean;

  // Whether the command asks for help, which gh answers without a PR.
  readonly asksHelp: boolean;
}
