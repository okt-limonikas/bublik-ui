/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { format, isSameDay, isSameYear, isValid } from 'date-fns';

/**
 * When a thread was last active, as short as it can be said: the time for
 * today, the day for this year, the day with the year before that. Empty for
 * a date that cannot be read.
 */
export function formatThreadTime(iso: string, now: Date = new Date()): string {
	const date = new Date(iso);
	if (!isValid(date)) return '';
	if (isSameDay(date, now)) return format(date, 'HH:mm');
	if (isSameYear(date, now)) return format(date, 'd MMM');
	return format(date, 'd MMM yyyy');
}
