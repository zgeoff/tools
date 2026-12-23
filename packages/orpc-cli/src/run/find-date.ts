const datePattern =
  /^(?<day>\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+\-]\d{2}:\d{2}))?$/v;

// Takes a date alone, as midnight in UTC, or a date and time with its offset. A time without one
// would mean another moment on each machine.
export function findDate(text: string): Date | undefined {
  const day = datePattern.exec(text)?.groups?.['day'];

  if (day === undefined) {
    return undefined;
  }

  const midnight = new Date(day);
  const date = new Date(text);

  if (Number.isNaN(midnight.getTime()) || Number.isNaN(date.getTime())) {
    return undefined;
  }

  // Some engines roll a day past the month's end over into the next month
  return midnight.toISOString().startsWith(day) ? date : undefined;
}
