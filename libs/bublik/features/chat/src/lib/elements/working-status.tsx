/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { useEffect, useState } from 'react';
import { LoaderCircleIcon } from 'lucide-react';

import { formatElapsed } from '../message-blocks';
import { Shimmer } from './shimmer';

/** Ticks once a second; the seconds since this component was mounted. */
function useSecondsSinceMount(): number {
	const [startedAt] = useState(() => Date.now());
	const [now, setNow] = useState(startedAt);

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, []);

	return (now - startedAt) / 1000;
}

function Elapsed() {
	const seconds = useSecondsSinceMount();

	return (
		<span className="shrink-0 text-[0.75rem] tabular-nums text-text-menu">
			{formatElapsed(seconds)}
		</span>
	);
}

/**
 * The sign of life under the conversation while a run is in flight: what the
 * assistant is doing and, for a run started here, for how long. Mount it for
 * the duration of the run: the clock counts from the mount.
 */
export function WorkingStatus({
	activity,
	hint,
	showElapsed = true
}: {
	activity: string;
	/** Said once next to the activity, e.g. where the answer will turn up. */
	hint?: string;
	/** Off when the run was not started here, so its start is unknown. */
	showElapsed?: boolean;
}) {
	return (
		<div
			role="status"
			className="flex min-w-0 items-center gap-2 py-1 text-[0.8125rem] text-text-secondary"
		>
			<LoaderCircleIcon
				aria-hidden="true"
				className="size-3.5 shrink-0 animate-spin text-primary"
			/>
			<Shimmer className="min-w-0 truncate">{`${activity}…`}</Shimmer>
			{showElapsed ? <Elapsed /> : null}
			{hint ? <span className="min-w-0 truncate">{hint}</span> : null}
		</div>
	);
}
