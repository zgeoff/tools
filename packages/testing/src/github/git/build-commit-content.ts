import type { GitIdentity } from '../types.ts';

export interface CommitContent {
  readonly tree: string;
  readonly parents: readonly string[];
  readonly message: string;
  readonly author: GitIdentity;
  readonly committer: GitIdentity;
}

// The bytes of a commit object. git commit-tree ends the message with a newline.
export function buildCommitContent(commit: CommitContent): Uint8Array {
  const lines = [
    `tree ${commit.tree}`,
    ...commit.parents.map((parent) => `parent ${parent}`),
    `author ${formatIdentity(commit.author)}`,
    `committer ${formatIdentity(commit.committer)}`,
  ];

  const message = commit.message.endsWith('\n') ? commit.message : `${commit.message}\n`;

  return new TextEncoder().encode(`${lines.join('\n')}\n\n${message}`);
}

function formatIdentity(identity: GitIdentity): string {
  const seconds = Math.floor(Date.parse(identity.date) / 1000);
  const offset = /(?<sign>[+-])(?<hours>\d{2}):?(?<minutes>\d{2})$/u.exec(identity.date)?.groups;

  const zone =
    offset === undefined ? '+0000' : `${offset['sign']}${offset['hours']}${offset['minutes']}`;

  return `${identity.name} <${identity.email}> ${seconds} ${zone}`;
}
