/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { AlertCircleIcon, RotateCcwIcon } from 'lucide-react';

import { ButtonTw } from '@/shared/tailwind-ui';

/**
 * A run that did not produce an answer: what went wrong and, when the last
 * message can be sent again, the way to do it.
 */
export function ChatError({
	title,
	message,
	onRetry
}: {
	title: string;
	message?: string;
	onRetry?: () => void;
}) {
	return (
		<div
			role="alert"
			className="flex items-start gap-2.5 rounded-lg border border-bg-error/30 bg-bg-error/10 px-3 py-2.5 text-[0.8125rem]"
		>
			<AlertCircleIcon
				aria-hidden="true"
				className="mt-0.5 size-4 shrink-0 text-bg-error"
			/>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<p className="font-medium text-text-primary">{title}</p>
				{message ? (
					<p className="break-words text-text-secondary">{message}</p>
				) : null}
			</div>
			{onRetry ? (
				<ButtonTw
					size="xss"
					variant="outline"
					className="shrink-0 bg-bg-primary"
					onClick={onRetry}
				>
					<RotateCcwIcon className="mr-1 size-3.5" />
					Retry
				</ButtonTw>
			) : null}
		</div>
	);
}

/** A run the user stopped: worth a line, not an alarm. */
export function ChatStopped() {
	return (
		<p className="text-[0.8125rem] text-text-secondary">Response stopped.</p>
	);
}
