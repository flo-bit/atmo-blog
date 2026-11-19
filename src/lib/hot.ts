/** How far back Discover looks. */
export const HOT_DAYS = 30;

/**
 * Recommendations, fading with age: a post needs about three times as many after two days,
 * and eight times as many after a week, to hold the place it had when it was new.
 */
export const hotScore = (recommends: number, ageDays: number) =>
	recommends / Math.pow(Math.max(ageDays, 0) + 2, 1.5);
