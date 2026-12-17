/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { describeTool } from './tool-labels';

describe('describeTool', () => {
	it('labels a Bublik tool', () => {
		expect(describeTool('get_run_overview')).toEqual({
			label: 'Reading the run overview',
			known: true
		});
		expect(describeTool('generate_file')).toEqual({
			label: 'Generating a file',
			known: true
		});
	});

	it('tidies the name of a tool it does not know', () => {
		expect(describeTool('search_jira-issues')).toEqual({
			label: 'Search jira issues',
			known: false
		});
	});

	it('is not fooled by names that objects inherit', () => {
		expect(describeTool('toString')).toEqual({
			label: 'ToString',
			known: false
		});
	});

	it('returns a name it cannot tidy as it is', () => {
		expect(describeTool('___')).toEqual({ label: '___', known: false });
	});
});
