# Test a GitHub client against the fake

`createFakeGitHub` from `@zgeoff/testing/github` is a small GitHub that holds state. Seed it, run
your client against it, and read back what changed. Install the `graphql`, `msw` and `zod` peers
beside the testing package.

## Set it up

List a module like this in the test preload, and call `github.reset()` there in `afterEach`.

```ts
import { createTestNetwork } from '@zgeoff/testing/fetch';
import { createFakeGitHub } from '@zgeoff/testing/github';

export const github = createFakeGitHub();
export const network = createTestNetwork({ handlers: github.handlers });
```

## Seed, run and read back

```ts
const app = github.apps.seed({ clientID: 'Iv1.kiln' }); // app.privateKey signs its JWT
github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln' } });
github.installations.seed({
  appID: app.id,
  repos: ['acme/kiln'],
  permissions: { contents: 'write' },
});
const pull = github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': '' } });

await client.mergePull('acme/kiln', pull.number); // your client, signed in as the app

github.pulls.read({ repo: 'acme/kiln', number: pull.number })?.merged; // true
```

The fake checks access on every request. When a test sends a made-up token, seed it with
`github.tokens.seed`.

## Change what it does

- To stage a race, a rate limit or a failure, wrap the fake with `github.intercept`.
- For a program that msw can't reach, call `github.startServer()`, which serves the API on loopback.
  Pass `tls` with a certificate and its key to serve HTTPS.
- For a GitHub Enterprise client, make a second fake, such as
  `createFakeGitHub({ apiURL: 'https://ghe.example/api/v3' })`, and add its handlers with
  `network.use`.

## Keep the diffed files small

The fake works out a patch with its own line diff, which takes memory that grows with the square of
the number of rewritten lines. A test that rewrites many thousands of lines of one text file is slow
or gets killed, so shrink the file.

## What it answers

Over REST, the fake answers for:

- apps and installation tokens;
- repos, branches, branch rules, collaborators, git data, contents and compare;
- pull requests, with their files, commits, merge, review comments, replies and reviews;
- issues and issue comments;
- check runs and statuses;
- releases by ID and by tag;
- workflow runs, by ID and by workflow;
- an app's webhook deliveries, one by one and a page at a time by cursor;
- raw file downloads, through msw only.

Over GraphQL, it answers:

- the `repository` query, for a pull request's review threads and for a release by its tag;
- `resolveReviewThread` and `unresolveReviewThread`;
- `updateRefs`;
- `enablePullRequestAutoMerge` and `disablePullRequestAutoMerge`.

The fake parses, validates and runs a GraphQL request with the `graphql` package, against the part
of GitHub's schema that it answers, so an answer holds only the fields that you select:

- A route, a field or a fragment type that the fake lacks fails the test through msw, and gets 501
  from the server with its name. A field that GitHub lacks too, such as a typo, fails the same way,
  and `@skip` doesn't hide it.
- Any other invalid request gets 200 with `errors`, in the words of the `graphql` package. An
  argument that the fake doesn't take, such as `reviewThreads(last:)`, is one.
- A refusal, such as a missing permission, gets 200 with GitHub's `type` and `path` in `errors`.

Auto-merge is only recorded: the fake never merges a pull request by itself.

A root review comment that you seed opens a thread, so seed the comment and then change the thread
with `github.reviewThreads.update`. A delivery's ID is a string, which keeps every digit of an ID
above 2^53.
