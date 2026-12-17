/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { formatThreadTime } from './thread-time';

// Local times throughout, so the result does not depend on the time zone the
// tests run in.
const NOW = new Date(2026, 10, 15, 13, 30);

describe('formatThreadTime', () => {
	it('gives the time for today', () => {
		expect(
			formatThreadTime(new Date(2026, 10, 15, 9, 5).toISOString(), NOW)
		).toBe('09:05');
	});

	it('gives the day for earlier this year', () => {
		expect(
			formatThreadTime(new Date(2026, 10, 14, 23, 59).toISOString(), NOW)
		).toBe('14 Nov');
		expect(
			formatThreadTime(new Date(2026, 0, 2, 12, 0).toISOString(), NOW)
		).toBe('2 Jan');
	});

	it('adds the year for earlier years', () => {
		expect(
			formatThreadTime(new Date(2025, 11, 31, 12, 0).toISOString(), NOW)
		).toBe('31 Dec 2025');
	});

	it('is empty for a date it cannot read', () => {
		expect(formatThreadTime('', NOW)).toBe('');
		expect(formatThreadTime('not a date', NOW)).toBe('');
	});
});
