// Whether git cannot hold both branches, because one name is a folder of the other.
export function isClashingBranchName(name: string, other: string): boolean {
  return name.startsWith(`${other}/`) || other.startsWith(`${name}/`);
}
