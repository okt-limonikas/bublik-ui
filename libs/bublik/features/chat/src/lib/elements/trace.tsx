/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { ReactNode } from 'react';
import { ChevronRightIcon } from 'lucide-react';

import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
	cn
} from '@/shared/tailwind-ui';

import { useHoldScrollPosition } from './conversation';
import { Shimmer } from './shimmer';

/**
 * `running`: in progress right now. `pending`: never finished and nothing is
 * working on it any more (a stopped or failed run). No status: done.
 */
export type TraceStatus = 'running' | 'pending' | 'error';

/**
 * What the assistant did on the way to its answer, as a list of quiet
 * one-line steps. A step opens to its details.
 */
export function Trace({
	className,
	children
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className={cn('flex w-full min-w-0 flex-col gap-1.5', className)}>
			{children}
		</div>
	);
}

function TraceLine({
	icon,
	title,
	description,
	status
}: {
	icon: ReactNode;
	title: string;
	description?: string;
	status?: TraceStatus;
}) {
	return (
		<>
			<span
				aria-hidden="true"
				className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-3.5"
			>
				{icon}
			</span>
			<span className="min-w-0 truncate">
				{status === 'running' ? <Shimmer>{title}</Shimmer> : title}
			</span>
			{description ? (
				<span className="hidden min-w-0 truncate font-mono text-[0.6875rem] opacity-70 sm:inline">
					{description}
				</span>
			) : null}
		</>
	);
}

/**
 * One step. With `children` it is a button that opens them; without, a plain
 * line. The details are only mounted while open, so a long tool result costs
 * nothing until someone asks for it.
 */
export function TraceStep({
	icon,
	title,
	description,
	status,
	children
}: {
	icon: ReactNode;
	title: string;
	description?: string;
	status?: TraceStatus;
	children?: ReactNode;
}) {
	const holdScrollPosition = useHoldScrollPosition();
	const lineClassName = cn(
		'flex w-fit max-w-full min-w-0 items-center gap-2 text-left text-[0.8125rem] text-text-secondary',
		status === 'error' && 'text-bg-error',
		status === 'pending' && 'opacity-60'
	);

	if (!children) {
		return (
			<div className={lineClassName} data-status={status}>
				<TraceLine
					icon={icon}
					title={title}
					description={description}
					status={status}
				/>
			</div>
		);
	}

	return (
		<Collapsible
			className="flex w-full min-w-0 flex-col"
			onOpenChange={holdScrollPosition}
		>
			<CollapsibleTrigger
				data-status={status}
				className={cn(
					lineClassName,
					'group rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
					status !== 'error' && 'hover:text-text-primary'
				)}
			>
				<TraceLine
					icon={icon}
					title={title}
					description={description}
					status={status}
				/>
				<ChevronRightIcon
					aria-hidden="true"
					className="size-3.5 shrink-0 transition-transform group-rdx-state-open:rotate-90"
				/>
			</CollapsibleTrigger>
			<CollapsibleContent>
				<div className="mb-1 ml-[7px] mt-1.5 flex min-w-0 flex-col gap-2 border-l border-border-primary pl-4 text-[0.8125rem] text-text-secondary">
					{children}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}

/**
 * A labelled block of raw detail inside a step: the arguments of a tool call
 * or what it returned. Long values scroll inside the block.
 */
export function TraceDetail({
	label,
	failed,
	children
}: {
	label: string;
	failed?: boolean;
	children: string;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<span className="text-[0.6875rem] font-semibold text-text-secondary">
				{label}
			</span>
			<pre
				className={cn(
					'styled-scrollbar max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md p-2 font-mono text-[0.75rem] leading-relaxed',
					failed
						? 'bg-bg-error/10 text-bg-error'
						: 'bg-primary-wash text-text-primary'
				)}
			>
				{children}
			</pre>
		</div>
	);
}
