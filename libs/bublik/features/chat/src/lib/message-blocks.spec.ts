/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { describe, expect, it } from 'vitest';
import type { UIMessage } from '@tanstack/ai-react';

import {
	activityOf,
	formatElapsed,
	prettyValue,
	toMessageBlocks
} from './message-blocks';

type Part = UIMessage['parts'][number];

function assistant(parts: Part[]): UIMessage {
	return { id: 'm1', role: 'assistant', parts };
}

const text = (content: string): Part => ({ type: 'text', content });
const thinking = (content: string): Part => ({ type: 'thinking', content });

function toolCall(name: string, overrides: Record<string, unknown> = {}): Part {
	return {
		type: 'tool-call',
		id: `call-${name}`,
		name,
		arguments: '{}',
		state: 'input-complete',
		...overrides
	} as Part;
}

const GENERATED_FILE = {
	file_id: 'f1',
	filename: 'report.csv',
	content_type: 'text/csv',
	size: 2048,
	download_url: '/api/v2/chat/files/f1'
};

describe('toMessageBlocks', () => {
	it('groups consecutive reasoning and tool steps into one trace', () => {
		const blocks = toMessageBlocks(
			assistant([
				thinking('Which run?'),
				toolCall('list_runs', { output: [] }),
				toolCall('get_run_overview', { output: {} }),
				text('Here it is.')
			]),
			false
		);

		expect(blocks.map((b) => b.kind)).toEqual(['trace', 'text']);
		const [trace] = blocks;
		expect(trace.kind === 'trace' && trace.steps.map((s) => s.kind)).toEqual([
			'thinking',
			'tool',
			'tool'
		]);
	});

	it('starts a new trace after text', () => {
		const blocks = toMessageBlocks(
			assistant([
				toolCall('list_runs', { output: [] }),
				text('Found two runs.'),
				toolCall('get_run_overview', { output: {} })
			]),
			false
		);

		expect(blocks.map((b) => b.kind)).toEqual(['trace', 'text', 'trace']);
	});

	it('gives every block and step a key of its own', () => {
		const blocks = toMessageBlocks(
			assistant([
				toolCall('list_runs', { output: [] }),
				toolCall('list_runs', { id: 'again', output: [] }),
				text('One.'),
				text('Two.')
			]),
			false
		);
		const keys = blocks.flatMap((b) =>
			b.kind === 'trace' ? [b.key, ...b.steps.map((s) => s.key)] : [b.key]
		);

		expect(new Set(blocks.map((b) => b.key)).size).toBe(blocks.length);
		expect(keys).toEqual(['trace-0', '0', '1', '2', '3']);
	});

	it('drops empty text and tool-result parts', () => {
		const blocks = toMessageBlocks(
			assistant([
				text(''),
				{
					type: 'tool-result',
					toolCallId: 'call-list_runs',
					content: '[]',
					state: 'complete'
				} as Part
			]),
			false
		);

		expect(blocks).toEqual([]);
	});

	it('shows a generated file as a download rather than a tool call', () => {
		const blocks = toMessageBlocks(
			assistant([
				toolCall('list_runs', { output: [] }),
				toolCall('generate_file', { output: JSON.stringify(GENERATED_FILE) }),
				text('The report is ready.')
			]),
			false
		);

		expect(blocks.map((b) => b.kind)).toEqual(['trace', 'file', 'text']);
		expect(blocks[1].kind === 'file' && blocks[1].file.filename).toBe(
			'report.csv'
		);
	});

	it('keeps a generate_file call that has no file yet in the trace', () => {
		const running = toMessageBlocks(
			assistant([toolCall('generate_file')]),
			true
		);
		const failed = toMessageBlocks(
			assistant([toolCall('generate_file', { state: 'error' })]),
			false
		);

		expect(running.map((b) => b.kind)).toEqual(['trace']);
		expect(failed.map((b) => b.kind)).toEqual(['trace']);
	});

	it('marks reasoning as live only at the end of a streaming message', () => {
		const parts = [thinking('First'), text('Answer'), thinking('Next')];
		const live = (isStreaming: boolean) =>
			toMessageBlocks(assistant(parts), isStreaming).flatMap((b) =>
				b.kind === 'trace'
					? b.steps.map((s) => s.kind === 'thinking' && s.live)
					: []
			);

		expect(live(true)).toEqual([false, true]);
		expect(live(false)).toEqual([false, false]);
	});

	it('keeps empty reasoning only while it is being written', () => {
		const message = assistant([text('Answer'), thinking('  ')]);

		expect(toMessageBlocks(message, false).map((b) => b.kind)).toEqual([
			'text'
		]);
		expect(toMessageBlocks(message, true).map((b) => b.kind)).toEqual([
			'text',
			'trace'
		]);
	});
});

describe('activityOf', () => {
	it('is waiting before the assistant has said anything', () => {
		expect(activityOf(undefined)).toBe('Working on it');
		expect(activityOf({ id: 'u', role: 'user', parts: [text('Hi')] })).toBe(
			'Working on it'
		);
		expect(activityOf(assistant([]))).toBe('Working on it');
	});

	it('names the tool that is running', () => {
		expect(activityOf(assistant([toolCall('get_log_lines')]))).toBe(
			'Reading log lines'
		);
	});

	it('is thinking once the last tool has returned', () => {
		expect(
			activityOf(assistant([toolCall('get_log_lines', { output: [] })]))
		).toBe('Thinking');
		expect(
			activityOf(
				assistant([
					toolCall('get_log_lines'),
					{
						type: 'tool-result',
						toolCallId: 'call-get_log_lines',
						content: '[]',
						state: 'complete'
					} as Part
				])
			)
		).toBe('Thinking');
	});

	it('follows the newest part', () => {
		expect(activityOf(assistant([text('Hm.'), thinking('Let me see')]))).toBe(
			'Thinking'
		);
		expect(
			activityOf(assistant([toolCall('list_runs', { output: [] }), text('So')]))
		).toBe('Writing');
	});
});

describe('prettyValue', () => {
	it('indents JSON, given as a string or as a value', () => {
		expect(prettyValue('{"run_id":1}')).toBe('{\n  "run_id": 1\n}');
		expect(prettyValue({ run_id: 1 })).toBe('{\n  "run_id": 1\n}');
	});

	it('leaves other text as it is', () => {
		expect(prettyValue('3 results')).toBe('3 results');
	});

	it('is empty when there is nothing to show', () => {
		expect(prettyValue(undefined)).toBe('');
		expect(prettyValue(null)).toBe('');
		expect(prettyValue('')).toBe('');
		expect(prettyValue('{}')).toBe('');
		expect(prettyValue({})).toBe('');
	});

	it('keeps values that are falsy but real', () => {
		expect(prettyValue([])).toBe('[]');
		expect(prettyValue(0)).toBe('0');
		expect(prettyValue(false)).toBe('false');
	});
});

describe('formatElapsed', () => {
	it('counts seconds, then minutes and seconds', () => {
		expect(formatElapsed(0)).toBe('0s');
		expect(formatElapsed(59.9)).toBe('59s');
		expect(formatElapsed(60)).toBe('1m 00s');
		expect(formatElapsed(75)).toBe('1m 15s');
		expect(formatElapsed(3600)).toBe('60m 00s');
	});

	it('never goes below zero', () => {
		expect(formatElapsed(-3)).toBe('0s');
	});
});
