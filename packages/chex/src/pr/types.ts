export type PrSubcommand = 'create' | 'edit';

// Where a body comes from: the --body text, a --body-file path, or `--body-file -`, which reads
// standard input.
export type BodySource =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'file'; readonly path: string }
  | { readonly kind: 'stdin' };

// The flags of `gh pr create` and `gh pr edit` that chex reads. The rest travel to gh untouched.
export interface PrFlags {
  readonly subcommand: PrSubcommand;

  // Whether the command asks for help, which gh answers without a PR.
  readonly help: boolean;

  readonly title: string | undefined;
  readonly body: BodySource | undefined;
  readonly base: string | undefined;
  readonly head: string | undefined;
  readonly repo: string | undefined;

  // The first word that is no flag or flag value: the PR that an edit names.
  readonly target: string | undefined;

  // The long names of the flags that leave the title or body text out, such as --fill.
  readonly textless: readonly string[];
}

export type PrPlan =
  | { readonly kind: 'refused'; readonly messages: readonly string[] }
  | {
      readonly kind: 'run';
      readonly title: string | undefined;
      readonly body: BodySource | undefined;
    };
