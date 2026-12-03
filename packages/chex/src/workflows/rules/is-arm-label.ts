const armLabelPattern = /(?:^|[-.])arm(?:64)?(?:$|[-.])/u;

export function isARMLabel(label: string): boolean {
  return armLabelPattern.test(label);
}
