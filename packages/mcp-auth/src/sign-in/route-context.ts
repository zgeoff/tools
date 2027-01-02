import type { EnrollmentState } from '../passkeys/create-enrollment-state.ts';
import type { ServiceState } from '../service-tokens/create-service-state.ts';
import type { Store } from '../store/open-store.ts';
import type { RefreshAnswers } from '../tokens/create-refresh-answers.ts';
import type { Clock, GrantID, GrantLimits, MCPAuthPaths, SecuritySink } from '../types.ts';
import type { SignInState } from './create-sign-in-state.ts';

// What every route reads: the server's identity, the sign-ins waiting for the
// owner, and the passkey enrollments in progress.
export interface RouteContext {
  readonly store: Store;
  readonly origin: string;

  // The one resource every token is bound to.
  readonly resource: string;
  readonly paths: MCPAuthPaths;
  readonly productName: string;
  readonly scopes: readonly string[];
  readonly clock: Clock;
  readonly security: SecuritySink;
  readonly services: ServiceState<string>;
  readonly signIns: SignInState;
  readonly enrollments: EnrollmentState;

  // the last refresh to take a turn on each grant
  readonly refreshes: Map<GrantID, Promise<unknown>>;
  readonly refreshAnswers: RefreshAnswers;
  readonly consentFields: Pick<
    GrantLimits<unknown>,
    'renderConsentFields' | 'parseConsentFields'
  > | null;
}
