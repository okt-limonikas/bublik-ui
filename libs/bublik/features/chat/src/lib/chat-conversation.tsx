/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { FormEvent, ReactNode, useEffect, useMemo, useRef } from 'react';
import type { UIMessage } from '@tanstack/ai-react';
import type { StickToBottomContext } from 'use-stick-to-bottom';

import { Icon, cn } from '@/shared/tailwind-ui';

import { ChatMessage } from './chat-message';
import {
	ChatError,
	ChatStopped,
	Conversation,
	ConversationContent,
	ConversationScrollButton,
	PromptInput,
	PromptInputSubmit,
	PromptInputTextarea,
	PromptInputToolbar,
	PromptInputTools,
	Suggestion,
	Suggestions,
	WorkingStatus,
	type PromptInputStatus
} from './elements';
import { activityOf } from './message-blocks';
import { regroupTrailingReasoning } from './regroup-reasoning';

const SUGGESTIONS = [
	'List the test runs from today',
	'Give me an overview of run 12345',
	'Show unexpected results for the latest run'
];

/** How the last run ended when it did not end with an answer. */
type ChatRunFailure = { kind: 'stopped' } | { kind: 'error'; message?: string };

interface ChatConversationProps {
	messages: readonly UIMessage[];
	/** `useChat().status`: drives the send button. */
	status: PromptInputStatus;
	/** A run started on this page is writing the last message. */
	isStreaming: boolean;
	/**
	 * A run is going on that this page is not connected to (the page was
	 * reloaded mid-answer): the answer arrives when the run is over.
	 */
	isBackgroundRun: boolean;
	failure: ChatRunFailure | null;
	/** Keep the thread to a readable centered column. */
	centered: boolean;
	input: string;
	onInputChange: (value: string) => void;
	onSend: (text: string) => void;
	onStop: () => void;
	onRetry: () => void;
	/** Controls in the message box next to the send button: model, effort, … */
	tools?: ReactNode;
}

/**
 * A thread and its message box. The messages scroll, following the answer as
 * it is written; the message box stays under them.
 */
function ChatConversation({
	messages,
	status,
	isStreaming,
	isBackgroundRun,
	failure,
	centered,
	input,
	onInputChange,
	onSend,
	onStop,
	onRetry,
	tools
}: ChatConversationProps) {
	const busy = isStreaming || isBackgroundRun;
	const scrollRef = useRef<StickToBottomContext>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Opening a thread is for typing into it.
	useEffect(() => textareaRef.current?.focus(), []);

	// A message's trailing reasoning is the model deciding its next step, so it
	// belongs at the head of the following turn -- otherwise the copy/actions bar
	// (which follows all parts) renders below reasoning meant for the next
	// message. See regroup-reasoning.ts.
	const displayMessages = useMemo(
		() => regroupTrailingReasoning(messages),
		[messages]
	);
	const lastIndex = displayMessages.length - 1;

	function send(text: string) {
		const trimmed = text.trim();
		if (!trimmed || busy) return;
		onSend(trimmed);
		// Sending from further up the thread: go and see the answer.
		void scrollRef.current?.scrollToBottom();
	}

	function handleSubmit(e: FormEvent) {
		e.preventDefault();
		send(input);
	}

	const columnClassName = cn('w-full', centered && 'mx-auto max-w-4xl');

	return (
		<main className="flex min-h-0 flex-grow flex-col rounded-b-md bg-bg-primary">
			<Conversation contextRef={scrollRef} className="min-h-0">
				<ConversationContent
					className={cn(
						columnClassName,
						'flex flex-col gap-4',
						messages.length === 0 && 'min-h-full'
					)}
				>
					{messages.length === 0 && !busy ? (
						<EmptyState onSuggestion={send} />
					) : (
						displayMessages.map((message, idx) => (
							<ChatMessage
								key={message.id}
								message={message}
								isStreaming={isStreaming && idx === lastIndex}
								onRetry={!busy && idx === lastIndex ? onRetry : undefined}
							/>
						))
					)}
					{isBackgroundRun ? (
						<WorkingStatus
							activity="Working in the background"
							hint="The response will appear here when it is ready."
							showElapsed={false}
						/>
					) : isStreaming ? (
						<WorkingStatus
							activity={activityOf(messages[messages.length - 1])}
						/>
					) : null}
					{busy || !failure ? null : failure.kind === 'stopped' ? (
						<ChatStopped />
					) : (
						<ChatError
							title="The assistant could not finish this response"
							message={failure.message}
							onRetry={messages.length > 0 ? onRetry : undefined}
						/>
					)}
				</ConversationContent>
				<ConversationScrollButton />
			</Conversation>
			<div className="shrink-0 pb-4 pt-1">
				{/* The message box keeps a fixed readable width, the same as the
				    centered thread column; the layout toggle only affects the
				    thread. */}
				<div className="mx-auto w-full max-w-4xl px-6">
					<PromptInput onSubmit={handleSubmit}>
						<PromptInputTextarea
							ref={textareaRef}
							value={input}
							onChange={(e) => onInputChange(e.target.value)}
							placeholder="Ask about runs, results, logs, history…"
							aria-label="Message to the assistant"
						/>
						<PromptInputToolbar>
							<PromptInputTools>{tools}</PromptInputTools>
							<PromptInputSubmit
								status={busy && status === 'ready' ? 'streaming' : status}
								type={busy ? 'button' : 'submit'}
								onClick={busy ? onStop : undefined}
								disabled={!busy && !input.trim()}
							/>
						</PromptInputToolbar>
					</PromptInput>
				</div>
			</div>
		</main>
	);
}

function EmptyState({
	onSuggestion
}: {
	onSuggestion: (suggestion: string) => void;
}) {
	return (
		<div className="flex w-full flex-1 flex-col items-center justify-center gap-4 text-center">
			<Icon name="Bulb" className="size-10 text-primary" />
			<div>
				<p className="text-[1rem] font-semibold text-text-primary">
					Ask anything about your test results
				</p>
				<p className="text-[0.8125rem] text-text-secondary">
					The assistant can query runs, results, logs, history and the
					dashboard.
				</p>
			</div>
			<Suggestions>
				{SUGGESTIONS.map((suggestion) => (
					<Suggestion
						key={suggestion}
						suggestion={suggestion}
						onClick={onSuggestion}
					/>
				))}
			</Suggestions>
		</div>
	);
}

export { ChatConversation };
export type { ChatConversationProps, ChatRunFailure };
