// The caller claims the row type, since a database hands rows back untyped.
export function toRows<Row>(rows: readonly unknown[]): Row[] {
  return rows as Row[];
}
