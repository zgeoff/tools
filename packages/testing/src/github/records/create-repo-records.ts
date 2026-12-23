import { writeChangedTree } from '../git/write-changed-tree.ts';
import { writeCommit } from '../git/write-commit.ts';
import { buildKey } from '../state/build-key.ts';
import { createID } from '../state/create-id.ts';
import type { FakeState } from '../state/types.ts';
import type { FakeGitHubRecords } from '../types.ts';
import { addRecord } from './add-record.ts';
import { parametersSchema } from './branch-rules/parameters-schema.ts';
import { buildChanged } from './build-changed.ts';
import { createRecords } from './create-records.ts';
import { createRepo, writeBranchCommit } from './create-repo.ts';
import { createUser } from './create-user.ts';
import { requireFreeBranchName } from './require-free-branch-name.ts';

export function createRepoRecords(
  state: FakeState,
): Pick<FakeGitHubRecords, 'repos' | 'collaborators' | 'branches' | 'branchRules'> {
  return {
    repos: createRecords({
      label: 'repo',
      readAll: () => [...state.repos.values()],
      read: (fullName) => state.repos.get(fullName),
      add: (input) => createRepo(state, input),
      change: (current, changes) => {
        const { files, ...fields } = changes;

        if ([...state.repos.values()].some((repo) => repo !== current && repo.id === changes.id)) {
          throw new Error(`a repo has the id ${changes.id} already`);
        }

        // Another id means that another repo took the name.
        const id = changes.id === undefined ? current.id : createID(state, 'repo', changes.id);
        const next = { ...current, ...fields, fullName: current.fullName, id };

        if (files !== undefined) {
          writeBranchCommit(state, {
            repo: next.fullName,
            branch: next.defaultBranch,
            files,
            message: 'change',
          });
        }

        state.repos.set(current.fullName, next);

        return next;
      },
    }),
    collaborators: createRecords({
      label: 'collaborator',
      readAll: () => [...state.collaborators.values()],
      read: (key) => state.collaborators.get(buildKey(key.repo, key.login)),
      add: (input) => {
        createUser(state, input.login);

        const key = buildKey(input.repo, input.login);

        return addRecord(state.collaborators, key, { ...input }, 'collaborator');
      },
      change: (current, changes) => {
        const next = { ...current, ...changes, repo: current.repo, login: current.login };

        state.collaborators.set(buildKey(current.repo, current.login), next);

        return next;
      },
    }),
    branches: createBranchRecords(state),
    branchRules: createRecords({
      label: 'branch rule',
      readAll: () => [...state.branchRules.values()],
      read: (id) => state.branchRules.get(id),
      add: (input) => {
        const id = createID(state, 'branch rule', input.id);

        return addRecord(state.branchRules, id, { ...input, id }, 'branch rule');
      },
      change: (current, changes) => {
        // A rule's parameters go with its type.
        const isRetyped = changes.type !== undefined && changes.type !== current.type;
        const { parameters, ...untyped } = current;
        const base = isRetyped ? untyped : current;
        const next = buildChanged<typeof current>(base, { ...changes, id: current.id });

        // The type of a change says nothing about the stored rule, so the pair is checked here.
        if (changes.parameters !== undefined) {
          parametersSchema[next.type].parse(changes.parameters);
        }

        state.branchRules.set(current.id, next);

        return next;
      },
    }),
  };
}

function createBranchRecords(state: FakeState): FakeGitHubRecords['branches'] {
  return createRecords({
    label: 'branch',
    readAll: () => [...state.branches.values()],
    read: (key) => state.branches.get(buildKey(key.repo, key.name)),
    add: (input) => {
      const repo = state.repos.get(input.repo);

      if (repo === undefined) {
        throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
      }

      requireFreeBranchName(state, { repo: repo.fullName, name: input.name });

      const start = state.branches.get(buildKey(repo.fullName, repo.defaultBranch))?.sha;

      const sha =
        input.files === undefined
          ? (input.sha ?? start)
          : writeCommit(state, repo.fullName, {
              tree: writeChangedTree(
                state,
                state.commits.get(repo.fullName)?.get(start ?? '')?.tree ?? null,
                input.files,
              ),
              parents: start === undefined ? [] : [start],
              message: 'change',
            }).sha;

      if (sha === undefined) {
        throw new Error(`${repo.fullName} is empty, so a new branch needs a sha or files`);
      }

      const { files, ...fields } = input;
      const value = { requiredChecks: [], ...fields, sha };

      return addRecord(state.branches, buildKey(repo.fullName, input.name), value, 'branch');
    },
    change: (current, changes) => {
      const { files, ...fields } = changes;
      const next = { ...current, ...fields, repo: current.repo, name: current.name };

      state.branches.set(buildKey(current.repo, current.name), next);

      if (files === undefined) {
        return next;
      }

      const sha = writeBranchCommit(state, {
        repo: current.repo,
        branch: current.name,
        files,
        message: 'change',
      });

      return { ...next, sha };
    },
  });
}
