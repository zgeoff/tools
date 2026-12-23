// By the package's name, so a workspace that typechecks this file reads the declarations, not the
// source, which needs this package's compiler conditions.
import { createTestNetwork } from '@zgeoff/testing/fetch';

// The one msw network of this repo's test process, which the root bunfig.toml preload reaches
// through the scripts workspace. No remote service has default handlers, so a test adds its own.
export const network = createTestNetwork({ handlers: [] });
