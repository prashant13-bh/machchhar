/** A player counts as onboarded once they finished the first-run night, or already had progress
 * from before onboarding existed (existing players must never be pushed back into the tutorial). */
export function hasFinishedOnboarding(save: {
  highestUnlockedLevel: number;
  totalSwatted: number;
  onboardingDone?: boolean;
}): boolean {
  return save.onboardingDone === true || save.highestUnlockedLevel > 1 || save.totalSwatted > 0;
}
