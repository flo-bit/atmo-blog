import { describe, expect, it } from 'vitest';
import { INGEST_BUDGET } from './runtime.js';

describe('scheduled ingest budget', () => {
	it('drains a bridge burst within minutes and stays well ahead of the steady rate', () => {
		// Measured on 2 December 2026: about 300 wanted commits a minute at most, and a burst of
		// 11,341 in one minute that left a 250-candidate cycle more than half an hour behind.
		const steadyPerMinute = 300;
		const burst = 11_341;
		expect(INGEST_BUDGET.maxCandidates).toBeGreaterThanOrEqual(5 * steadyPerMinute);
		expect(Math.ceil(burst / (INGEST_BUDGET.maxCandidates - steadyPerMinute))).toBeLessThanOrEqual(
			5
		);
		// Cron cycles run each minute; a cycle must end before the next begins.
		expect(INGEST_BUDGET.maxDrainMs).toBeLessThanOrEqual(30_000);
	});
});
