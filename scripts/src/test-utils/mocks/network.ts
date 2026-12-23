// The one msw network of a test process, which the root bunfig.toml lists as a preload. It lives in
// @zgeoff/testing, so that package's tests reach it without a cycle between the workspaces.
export { network } from '@zgeoff/testing/test-utils/mocks/network';
