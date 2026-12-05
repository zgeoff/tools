// Whether a file is the place named, or sits under the folder named. `.` names the repo root.
export function isInside(file: string, where: string): boolean {
  return where === '.' || file === where || file.startsWith(`${where}/`);
}
