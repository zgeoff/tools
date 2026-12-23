import { buildSchema } from 'graphql';

// The part of GitHub's public schema that the fake answers, with GitHub's names, nullability and
// types. A field missing from here fails a request as one the fake has no route for.
export const graphqlSchema = buildSchema(`
  scalar BigInt
  scalar DateTime
  scalar GitObjectID
  scalar GitRefname

  type Query {
    repository(owner: String!, name: String!): Repository
  }

  type Mutation {
    resolveReviewThread(input: ResolveReviewThreadInput!): ResolveReviewThreadPayload
    unresolveReviewThread(input: UnresolveReviewThreadInput!): UnresolveReviewThreadPayload
    updateRefs(input: UpdateRefsInput!): UpdateRefsPayload
    enablePullRequestAutoMerge(
      input: EnablePullRequestAutoMergeInput!
    ): EnablePullRequestAutoMergePayload
    disablePullRequestAutoMerge(
      input: DisablePullRequestAutoMergeInput!
    ): DisablePullRequestAutoMergePayload
  }

  type Repository {
    id: ID!
    name: String!
    nameWithOwner: String!
    pullRequest(number: Int!): PullRequest
    release(tagName: String!): Release
  }

  type PullRequest {
    id: ID!
    number: Int!
    autoMergeRequest: AutoMergeRequest
    reviewThreads(after: String, first: Int): PullRequestReviewThreadConnection!
  }

  type AutoMergeRequest {
    mergeMethod: PullRequestMergeMethod!
  }

  type PullRequestReviewThreadConnection {
    nodes: [PullRequestReviewThread]
    pageInfo: PageInfo!
    totalCount: Int!
  }

  type PullRequestReviewThread {
    id: ID!
    isOutdated: Boolean!
    isResolved: Boolean!
    line: Int
    path: String!
    comments(after: String, first: Int): PullRequestReviewCommentConnection!
  }

  type PullRequestReviewCommentConnection {
    nodes: [PullRequestReviewComment]
    pageInfo: PageInfo!
    totalCount: Int!
  }

  type PullRequestReviewComment {
    author: Actor
    body: String!
    createdAt: DateTime!
    databaseId: Int
    fullDatabaseId: BigInt
    id: ID!
    path: String!
  }

  interface Actor {
    login: String!
  }

  type Bot implements Actor {
    login: String!
  }

  type Organization implements Actor {
    login: String!
  }

  type User implements Actor {
    login: String!
  }

  type PageInfo {
    endCursor: String
    hasNextPage: Boolean!
  }

  type Release {
    databaseId: Int
    id: ID!
    isDraft: Boolean!
    isPrerelease: Boolean!
    name: String
    publishedAt: DateTime
    tagName: String!
  }

  enum PullRequestMergeMethod {
    MERGE
    REBASE
    SQUASH
  }

  enum PullRequestReviewThreadResolutionReason {
    ADDRESSED
    INVALID
    WONT_FIX
  }

  input ResolveReviewThreadInput {
    clientMutationId: String
    resolutionReason: PullRequestReviewThreadResolutionReason
    threadId: ID!
  }

  input UnresolveReviewThreadInput {
    clientMutationId: String
    threadId: ID!
  }

  input UpdateRefsInput {
    clientMutationId: String
    refUpdates: [RefUpdate!]!
    repositoryId: ID!
  }

  input RefUpdate {
    afterOid: GitObjectID!
    beforeOid: GitObjectID
    force: Boolean = false
    name: GitRefname!
  }

  input EnablePullRequestAutoMergeInput {
    authorEmail: String
    clientMutationId: String
    commitBody: String
    commitHeadline: String
    expectedHeadOid: GitObjectID
    includeStack: Boolean = false
    mergeMethod: PullRequestMergeMethod = MERGE
    pullRequestId: ID!
  }

  input DisablePullRequestAutoMergeInput {
    clientMutationId: String
    includeStack: Boolean = false
    pullRequestId: ID!
  }

  type ResolveReviewThreadPayload {
    clientMutationId: String
    thread: PullRequestReviewThread
  }

  type UnresolveReviewThreadPayload {
    clientMutationId: String
    thread: PullRequestReviewThread
  }

  type UpdateRefsPayload {
    clientMutationId: String
  }

  type EnablePullRequestAutoMergePayload {
    clientMutationId: String
    pullRequest: PullRequest
  }

  type DisablePullRequestAutoMergePayload {
    clientMutationId: String
    pullRequest: PullRequest
  }
`);
