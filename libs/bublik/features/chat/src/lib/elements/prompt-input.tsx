/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import {
	ButtonHTMLAttributes,
	FormHTMLAttributes,
	KeyboardEvent,
	ReactNode,
	TextareaHTMLAttributes,
	forwardRef,
	useImperativeHandle,
	useLayoutEffect,
	useRef
} from 'react';
import { ArrowUpIcon, Loader2Icon, SquareIcon } from 'lucide-react';

import { cn } from '@/shared/tailwind-ui';

/** `useChat().status` — drives the submit button icon. */
export type PromptInputStatus = 'ready' | 'submitted' | 'streaming' | 'error';

/** The message box: one surface holding the text and its toolbar. */
export function PromptInput({
	className,
	...props
}: FormHTMLAttributes<HTMLFormElement>) {
	return (
		<form
			className={cn(
				'rounded-xl border border-border-input bg-bg-primary shadow-sm transition-colors focus-within:border-primary',
				className
			)}
			{...props}
		/>
	);
}

/** Tallest the text grows before it scrolls, in px (about eight lines). */
const MAX_TEXTAREA_HEIGHT = 192;

/**
 * Starts one line tall and grows with the text. Enter sends, Shift+Enter adds
 * a line.
 */
export const PromptInputTextarea = forwardRef<
	HTMLTextAreaElement,
	TextareaHTMLAttributes<HTMLTextAreaElement>
>(function PromptInputTextarea({ className, onKeyDown, value, ...props }, ref) {
	const innerRef = useRef<HTMLTextAreaElement>(null);
	useImperativeHandle(ref, () => innerRef.current as HTMLTextAreaElement);

	// The height follows the content: reset it first so it can also shrink.
	useLayoutEffect(() => {
		const el = innerRef.current;
		if (!el) return;
		el.style.height = 'auto';
		el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
	}, [value]);

	function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
		onKeyDown?.(e);
		if (e.defaultPrevented) return;
		if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
			e.preventDefault();
			e.currentTarget.form?.requestSubmit();
		}
	}

	return (
		<textarea
			rows={1}
			value={value}
			onKeyDown={handleKeyDown}
			className={cn(
				'styled-scrollbar block w-full resize-none border-none bg-transparent px-4 pb-1 pt-3 text-[0.875rem] leading-relaxed text-text-primary outline-none placeholder:text-text-menu focus:outline-none focus:ring-0',
				className
			)}
			{...props}
			ref={innerRef}
		/>
	);
});

export function PromptInputToolbar({
	className,
	children
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			className={cn('flex items-center justify-between gap-2 p-2', className)}
		>
			{children}
		</div>
	);
}

export function PromptInputTools({
	className,
	children
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className={cn('flex min-w-0 items-center gap-1', className)}>
			{children}
		</div>
	);
}

/**
 * Submit button whose icon tracks the run lifecycle: send arrow when idle,
 * spinner while the request is being submitted, stop square while streaming
 * (the caller flips it to `type="button"` + `onClick={stop}` then).
 */
export function PromptInputSubmit({
	status,
	className,
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { status: PromptInputStatus }) {
	return (
		<button
			aria-label={
				status === 'streaming' || status === 'submitted' ? 'Stop' : 'Send'
			}
			className={cn(
				'flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-white transition-colors hover:bg-primary/90 disabled:bg-border-primary disabled:text-text-menu',
				className
			)}
			{...props}
		>
			{status === 'submitted' ? (
				<Loader2Icon className="size-4 animate-spin" />
			) : status === 'streaming' ? (
				<SquareIcon className="size-3.5 fill-current" />
			) : (
				<ArrowUpIcon className="size-4" />
			)}
		</button>
	);
}
