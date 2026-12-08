// The flags every command takes, which no input field and no extra command may name.
export const reservedFlags = ['help', 'version', 'human', 'input', 'input-file'];
export const reservedShortFlags = ['h', 'v'];

// The codes Bun and Node give an error when no server answers.
export const connectionErrorCodes = [
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ConnectionRefused',
];

export const unavailableErrorCodes = [
  'TIMEOUT',
  'TOO_MANY_REQUESTS',
  'BAD_GATEWAY',
  'SERVICE_UNAVAILABLE',
  'GATEWAY_TIMEOUT',
];

export const unavailableStatuses = [408, 429, 502, 503, 504];
export const jsonSchemaTarget = 'draft-2020-12';
