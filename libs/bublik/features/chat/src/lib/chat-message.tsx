/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { UIMessage } from '@tanstack/ai-react';
import {
	AlertTriangleIcon,
	BrainIcon,
	CheckIcon,
	CopyIcon,
	RefreshCwIcon,
	WrenchIcon
} from 'lucide-react';

import { useCopyToClipboard } from '@/shared/hooks';
import { Tooltip, toast } from '@/shared/tailwind-ui';

import {
	FileCard,
	Message,
	MessageAction,
	MessageActions,
	MessageContent,
	Response,
	Trace,
	TraceDetail,
	TraceStep,
	getToolOutput,
	getToolStatus,
	type ToolCallPart,
	type TraceStatus
} from './elements';
import {
	prettyValue,
	toMessageBlocks,
	type MessageBlock,
	type ThinkingPart
} from './message-blocks';
import { messageText } from './thread-markdown';
import { describeTool } from './tool-labels';

interface ChatMessageProps {
	message: UIMessage;
	/** The run is still writing this message. */
	isStreaming: boolean;
	/** Sends the last user message again; only offered on the last message. */
	onRetry?: () => void;
}

/**
 * One message of the thread. A user turn is a bubble with the text as typed.
 * An assistant turn is its answer as markdown, with the reasoning and tool
 * calls that led to it as a quiet trace in between.
 */
function ChatMessage({ message, isStreaming, onRetry }: ChatMessageProps) {
	if (message.role === 'user') {
		return (
			<Message from="user">
				<MessageContent from="user">
					<div className="whitespace-pre-wrap break-words">
						{messageText(message)}
					</div>
				</MessageContent>
			</Message>
		);
	}

	return (
		<Message from="assistant">
			<MessageContent from="assistant">
				<AssistantBlocks message={message} isStreaming={isStreaming} />
			</MessageContent>
			{!isStreaming ? (
				<AssistantMessageActions message={message} onRetry={onRetry} />
			) : null}
		</Message>
	);
}

function AssistantBlocks({
	message,
	isStreaming
}: {
	message: UIMessage;
	isStreaming: boolean;
}) {
	const blocks = useMemo(
		() => toMessageBlocks(message, isStreaming),
		[message, isStreaming]
	);

	return (
		<>
			{blocks.map((block) => (
				<Block
					key={block.key}
					block={block}
					message={message}
					isStreaming={isStreaming}
				/>
			))}
		</>
	);
}

function Block({
	block,
	message,
	isStreaming
}: {
	block: MessageBlock;
	message: UIMessage;
	isStreaming: boolean;
}) {
	switch (block.kind) {
		case 'text':
			return <Response>{block.content}</Response>;
		case 'file':
			return <FileCard file={block.file} />;
		case 'structured':
			return (
				<pre className="styled-scrollbar overflow-x-auto rounded-md bg-primary-wash p-2 font-mono text-[0.75rem]">
					{JSON.stringify(block.data, null, 2)}
				</pre>
			);
		case 'trace':
			return (
				<Trace>
					{block.steps.map((step) =>
						step.kind === 'thinking' ? (
							<ThinkingStep key={step.key} part={step.part} live={step.live} />
						) : (
							<ToolStep
								key={step.key}
								part={step.part}
								message={message}
								isStreaming={isStreaming}
							/>
						)
					)}
				</Trace>
			);
	}
}

function ThinkingStep({ part, live }: { part: ThinkingPart; live: boolean }) {
	return (
		<TraceStep
			icon={<BrainIcon />}
			title={live ? 'Thinking' : 'Reasoning'}
			status={live ? 'running' : undefined}
		>
			{part.content.trim() ? <Response>{part.content}</Response> : null}
		</TraceStep>
	);
}

/** One tool call: what it does, opening to its parameters and its result. */
function ToolStep({
	part,
	message,
	isStreaming
}: {
	part: ToolCallPart;
	message: UIMessage;
	isStreaming: boolean;
}) {
	const toolStatus = getToolStatus(part, message);
	const { output, errorText } = getToolOutput(part, message);
	const { label, known } = describeTool(part.name);
	const parameters = prettyValue(part.arguments);
	const result = prettyValue(output);

	// A call without a result is running only while its run is: afterwards
	// (stopped, failed) it is one that never finished.
	const status: TraceStatus | undefined =
		toolStatus === 'error'
			? 'error'
			: toolStatus === 'running'
			? isStreaming
				? 'running'
				: 'pending'
			: undefined;

	return (
		<TraceStep
			icon={toolStatus === 'error' ? <AlertTriangleIcon /> : <WrenchIcon />}
			title={label}
			description={known ? part.name : undefined}
			status={status}
		>
			{parameters ? (
				<TraceDetail label="Parameters">{parameters}</TraceDetail>
			) : null}
			{errorText ? (
				<TraceDetail label="Error" failed>
					{errorText}
				</TraceDetail>
			) : result ? (
				<TraceDetail label="Result">{result}</TraceDetail>
			) : (
				<p className="text-[0.75rem]">
					{toolStatus !== 'running'
						? 'The tool returned nothing.'
						: isStreaming
						? 'Waiting for the result…'
						: 'No result was recorded.'}
				</p>
			)}
		</TraceStep>
	);
}

function AssistantMessageActions({
	message,
	onRetry
}: {
	message: UIMessage;
	onRetry?: () => void;
}) {
	const [isCopied, setIsCopied] = useState(false);
	const timeoutRef = useRef<number>(0);
	const [, copy] = useCopyToClipboard();

	useEffect(() => () => window.clearTimeout(timeoutRef.current), []);

	// Reasoning and tool calls are not copyable; a turn without response text
	// (e.g. reasoning-only) gets no copy button.
	const text = messageText(message);
	if (!text && !onRetry) return null;

	async function handleCopy() {
		const success = await copy(text);
		if (success) {
			setIsCopied(true);
			window.clearTimeout(timeoutRef.current);
			timeoutRef.current = window.setTimeout(() => setIsCopied(false), 2000);
		} else {
			toast.error('Failed to copy to clipboard');
		}
	}

	return (
		<MessageActions>
			{text ? (
				<Tooltip content="Copy response">
					<MessageAction
						onClick={() => void handleCopy()}
						aria-label="Copy response"
					>
						{isCopied ? (
							<CheckIcon className="size-3.5" />
						) : (
							<CopyIcon className="size-3.5" />
						)}
					</MessageAction>
				</Tooltip>
			) : null}
			{onRetry ? (
				<Tooltip content="Retry response">
					<MessageAction onClick={onRetry} aria-label="Retry response">
						<RefreshCwIcon className="size-3.5" />
					</MessageAction>
				</Tooltip>
			) : null}
		</MessageActions>
	);
}

export { ChatMessage };
export type { ChatMessageProps };
