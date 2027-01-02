export interface TokenForm {
  readonly form: Readonly<URLSearchParams>;
  readonly body: string;
}

export interface TokenAnswer {
  readonly response: Response;

  // whether the request made a replaced refresh token work again
  readonly isReopened: boolean;
}
