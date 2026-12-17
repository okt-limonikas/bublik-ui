/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import type { UIMessage } from '@tanstack/ai-react';

import { parseGeneratedFile, type GeneratedFile } from './elements/file-card';
import {
	getToolOutput,
	getToolStatus,
	type ToolCallPart
} from './elements/part-state';
import { describeTool } from './tool-labels';

type Part = UIMessage['parts'][number];
export type ThinkingPart = Extract<Part, { type: 'thinking' }>;

/** One line of a trace: a reasoning block or a tool call. */
export type TraceStep =
	| { kind: 'thinking'; key: string; part: ThinkingPart; live: boolean }
	| { kind: 'tool'; key: string; part: ToolCallPart };

/** What an assistant message is rendered from, in order. */
export type MessageBlock =
	| { kind: 'text'; key: string; content: string }
	| { kind: 'trace'; key: string; steps: TraceStep[] }
	| { kind: 'file'; key: string; file: GeneratedFile }
	| { kind: 'structured'; key: string; data: unknown };

/**
 * Split an assistant message into blocks. Consecutive reasoning and tool
 * steps become one trace, so a run of ten tool calls reads as ten quiet lines
 * rather than ten cards; text stays text, and a file the assistant generated
 * stands on its own as a download.
 *
 * `isStreaming` marks the message that is still being written: only its last
 * part can be reasoning in progress, and only there is an empty reasoning part
 * worth a line.
 */
export function toMessageBlocks(
	message: UIMessage,
	isStreaming: boolean
): MessageBlock[] {
	const blocks: MessageBlock[] = [];
	const lastIndex = message.parts.length - 1;

	function addStep(step: TraceStep) {
		const last = blocks[blocks.length - 1];
		if (last?.kind === 'trace') last.steps.push(step);
		else
			blocks.push({ kind: 'trace', key: `trace-${step.key}`, steps: [step] });
	}

	message.parts.forEach((part, index) => {
		const key = String(index);
		switch (part.type) {
			case 'text':
				if (part.content) {
					blocks.push({ kind: 'text', key, content: part.content });
				}
				break;
			case 'thinking': {
				const live = isStreaming && index === lastIndex;
				if (part.content.trim() || live) {
					addStep({ kind: 'thinking', key, part, live });
				}
				break;
			}
			case 'tool-call': {
				if (part.name === 'generate_file') {
					const { output, errorText } = getToolOutput(part, message);
					const file = errorText ? null : parseGeneratedFile(output);
					if (file) {
						blocks.push({ kind: 'file', key, file });
						break;
					}
				}
				addStep({ kind: 'tool', key, part });
				break;
			}
			case 'structured-output':
				blocks.push({
					kind: 'structured',
					key,
					data: part.data ?? part.partial ?? part.raw
				});
				break;
			default:
				// A tool result is shown with the call it answers.
				break;
		}
	});

	return blocks;
}

/**
 * What the assistant is doing right now, from the newest part of the message
 * it is writing: the label of the tool that is running, or thinking, or
 * writing the answer.
 */
export function activityOf(message: UIMessage | undefined): string {
	// Nothing has come back yet: the request is on its way or the model has
	// not produced its first token.
	if (!message || message.role !== 'assistant' || message.parts.length === 0) {
		return 'Working on it';
	}
	for (let i = message.parts.length - 1; i >= 0; i--) {
		const part = message.parts[i];
		if (part.type === 'tool-result') continue;
		if (part.type === 'text') return 'Writing';
		if (part.type === 'tool-call') {
			// A finished call means the model is deciding what to do with it.
			return getToolStatus(part, message) === 'running'
				? describeTool(part.name).label
				: 'Thinking';
		}
		return 'Thinking';
	}
	return 'Thinking';
}

/**
 * A tool's arguments or result as text for a detail block: JSON is indented,
 * whether it arrives as a value or as a string; nothing worth showing is `''`.
 */
export function prettyValue(value: unknown): string {
	if (value === undefined || value === null || value === '') return '';
	let text: string;
	if (typeof value === 'string') {
		try {
			text = JSON.stringify(JSON.parse(value), null, 2);
		} catch {
			text = value;
		}
	} else {
		text = JSON.stringify(value, null, 2);
	}
	return text === '{}' ? '' : text;
}

/** `75` -> `1m 15s`; under a minute only the seconds. */
export function formatElapsed(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	if (total < 60) return `${total}s`;
	const minutes = Math.floor(total / 60);
	return `${minutes}m ${String(total % 60).padStart(2, '0')}s`;
}
