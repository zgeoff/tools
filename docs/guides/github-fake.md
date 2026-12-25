# Test a GitHub client against the fake

`createFakeGitHub` from `@zgeoff/testing/github` is a small GitHub that holds state. Seed it, run
your client against it, and read back what changed. Install the `graphql`, `msw` and `zod` peers
beside the testing package.

## Set it up

Add a module like this to `preload` under `[test]` in `bunfig.toml`:

```ts
import { afterEach } from 'bun:test';
import { createTestNetwork } from '@zgeoff/testing/fetch';
import { createFakeGitHub } from '@zgeoff/testing/github';

export const github = createFakeGitHub();
export const network = createTestNetwork({ handlers: github.handlers });

afterEach(github.reset); // removes every record, so seed in each test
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

The fake checks access on every request, as GitHub does, and answers 401 to a token it doesn't know.
When a test sends a made-up token, seed it first, with the `user` or the `installationID` it belongs
to:

```ts
github.tokens.seed({ token: 'ghp_kiln', user: 'mira' });
```

To start with a resolved review thread, seed a review comment, which opens the thread, and then
update the thread:

```ts
const comment = github.reviewComments.seed({
  repo: 'acme/kiln',
  number: pull.number,
  path: 'glaze.ts',
});
const [thread] = github.reviewThreads.list({ rootCommentID: comment.id });

github.reviewThreads.update(thread.id, { isResolved: true });
```

To choose the SHAs of a pull request, seed the base commit and its branch first, and name the head
in the pull request:

```ts
const [base, head] = ['a'.repeat(40), 'b'.repeat(40)];

github.repos.seed({ fullName: 'acme/vase' });
github.commits.seed({ repo: 'acme/vase', sha: base, files: { 'glaze.ts': 'blue' } });
github.branches.seed({ repo: 'acme/vase', name: 'main', sha: base });
github.pulls.seed({ repo: 'acme/vase', headSHA: head, files: { 'glaze.ts': 'red' } });
```

To give a repo a tag, seed it. With no `sha`, the tag points at the head of the default branch:

```ts
github.repos.seed({ fullName: 'acme/urn', files: { 'glaze.ts': 'blue' } });
github.tags.seed({ repo: 'acme/urn', name: 'v1.0.0' });
```

To check what your client sent, read `github.requests`. It lists the method, path, headers and body
of each request that reached the fake, including one that the fake refused or that `intercept`
answered. It leaves out a request that another msw handler answered, and one to a route that the
fake lacks.

Most reads of a public repo need no token, so a test can pass while your client sends none. To check
that your client signs in, seed the repo with `private: true`. The fake then answers 404, unless the
token belongs to the repo's owner, to a collaborator that you seed, or to an app installed on the
repo. To shut the owner out, seed them as a collaborator with the permission `none`.

## Change what it does

- When a test needs its own options, make a second fake inside that test, and add its handlers with
  `network.use(...own.handlers)`, because the preload connects and resets only the first fake.
- When your code runs on a test clock, make a fake with that clock, as
  `createFakeGitHub({ clock })`. The fake checks the times in an app's JWT against its own clock,
  and expires each token it mints for an installation after an hour. Your code can get a 401 when
  its clock differs.
- To test paging with a few records, make a fake with a small page, such as
  `createFakeGitHub({ maxPageSize: 2 })`.
- To stage a race, a rate limit or a failure, wrap the fake with `github.intercept`. Call `answer()`
  for the fake's own answer, or return yours:

  ```ts
  github.intercept((request, answer) =>
    request.url.endsWith('/pulls/1/merge') ? new Response(null, { status: 429 }) : answer(),
  );
  ```

- To choose the tokens an installation mints, list them in its `tokens`. The fake hands out each one
  once, and then makes its own.
- For a program that msw can't reach, call `github.startServer()`, and give the program the `url` it
  returns. The server listens on loopback and stops after the test. Pass `tls` with a certificate
  and its key to serve HTTPS.
- For a GitHub Enterprise client, make a fake at its address, such as
  `createFakeGitHub({ apiURL: 'https://ghe.example/api/v3' })`.

## Keep the diffed files small

Keep each text file that a test rewrites small. A test that rewrites many thousands of lines of one
file is slow or gets killed, because the memory for the fake's line diff grows with the square of
the number of rewritten lines.

## What it answers

Over REST, the fake answers for:

- apps and installation tokens;
- repos, branches, branch rules (you can't delete a branch that has a `deletion` rule),
  collaborators, git data, contents and compare;
- lightweight tags, which you seed with `github.tags`: a client can read their refs, or name a
  commit by a tag. A bare name that a branch and a tag share means the branch, except for a source
  archive, which gets GitHub's 300;
- source archives as gzipped tars, through a redirect to `codeload.github.com`. A fake at a GitHub
  Enterprise address redirects to `/_codeload` on that host, and the server redirects to its own
  `/_codeload`. A private repo's redirect carries a token in its URL, and the link works for five
  minutes;
- pull requests, with their files, commits, merge, review comments, replies and reviews, where a
  file that moves unchanged is a rename, and one that moves and changes is a removal and an
  addition;
- issues and issue comments;
- check runs and statuses;
- releases by ID and by tag, with a draft only by ID and only for a token that can write contents;
- workflow runs, by ID and by workflow;
- an app's webhook deliveries, one by one and a page at a time by cursor, each with a string for its
  ID, which keeps every digit of an ID above 2^53;
- raw file downloads, through msw only.

A route that the fake lacks fails the test through msw, and gets 501 from the server. A token
without the permission gets GitHub's 403, or 404 for a private repo that it can't see.

Over GraphQL, it answers:

- the `repository` query, for a pull request's review threads and for a release by its tag;
- `resolveReviewThread` and `unresolveReviewThread`, for an app with write access to both contents
  and pull requests, as App owners report that GitHub requires;
- `updateRefs`;
- `enablePullRequestAutoMerge` and `disablePullRequestAutoMerge`.

The fake parses, validates and runs a GraphQL request with the `graphql` package, against the part
of GitHub's schema that the fake covers. An answer holds only the fields that you select. A request
can fail in these ways:

- A field or a fragment type that the fake lacks fails the test through msw, and gets 501 from the
  server, which names what is missing. A misspelled field fails the same way, even under `@skip`.
- A request that is invalid in another way, such as one with an argument that the fake doesn't take,
  gets 200 with `errors`, in the words of the `graphql` package.
- A refusal, such as a missing permission, gets 200 with GitHub's `type` and `path` in `errors`.

Auto-merge is only recorded: the fake never merges a pull request by itself.
