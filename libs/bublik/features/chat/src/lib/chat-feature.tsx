/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import {
	MutableRefObject,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { useDispatch } from 'react-redux';
import { useParams } from 'react-router-dom';
import {
	fetchServerSentEvents,
	useChat,
	type UIMessage
} from '@tanstack/ai-react';
import {
	CopyIcon,
	DownloadIcon,
	FoldHorizontalIcon,
	UnfoldHorizontalIcon
} from 'lucide-react';

import { config } from '@/bublik/config';
import {
	bublikAPI,
	BUBLIK_TAG,
	useGetChatModelsQuery,
	useGetChatThreadQuery,
	useCancelChatRunMutation,
	type ChatContextUsage,
	type ChatModel,
	type ChatProvider
} from '@/services/bublik-api';
import { useNavigateWithProject } from '@/bublik/features/projects';
import { useLocalStorage } from '@/shared/hooks';
import { ButtonTw, Icon, toast } from '@/shared/tailwind-ui';

import { ChatConversation, type ChatRunFailure } from './chat-conversation';
import { ContextUsageIndicator, EffortSelect, ModelSelect } from './elements';
import { threadToMarkdown, downloadMarkdown } from './thread-markdown';
import { ChatThreadSidebar } from './sidebar/chat-thread-sidebar';

/** A concrete model selection: which provider + model id to run. */
interface Selection {
	provider: string;
	model: string;
}

const SELECTION_DELIMITER = '|||';

function encodeSelection(s: Selection): string {
	return `${s.provider}${SELECTION_DELIMITER}${s.model}`;
}

function decodeSelection(value: string): Selection {
	const [provider, model] = value.split(SELECTION_DELIMITER);
	return { provider, model };
}

function chatUrl(selection: Selection, effort: string | null): string {
	const params = new URLSearchParams({
		provider: selection.provider,
		model: selection.model
	});
	if (effort) params.set('effort', effort);
	return `${config.rootUrl}/api/v2/chat?${params.toString()}`;
}

/**
 * Model/effort picker state. Owned by ChatPanel (it drives the thread remount
 * key) but rendered inside the prompt input toolbar, so it is threaded down
 * through ChatThread -> ChatThreadConversation.
 */
interface ModelControls {
	providers: ChatProvider[];
	selection: Selection;
	onSelectionChange: (selection: Selection) => void;
	selectedModel: ChatModel | undefined;
	effort: string | null;
	onEffortChange: (effort: string) => void;
}

export function ChatFeature() {
	return (
		<div className="flex h-full gap-1 p-2">
			<aside className="w-[300px] flex-shrink-0 overflow-hidden bg-bg-primary rounded-md">
				<ChatThreadSidebar />
			</aside>
			<div className="flex flex-col flex-1 min-w-0 gap-1">
				<ChatPanel />
			</div>
		</div>
	);
}

function ChatPanel() {
	const { threadId } = useParams();
	const navigate = useNavigateWithProject();
	const { data, isLoading, error } = useGetChatModelsQuery(undefined, {
		refetchOnMountOrArgChange: true
	});

	// Every conversation needs a stable id (the persistence + AG-UI key). For a
	// bare `/chat`, mint one and move to `/chat/:threadId`; the thread row is
	// created lazily in Postgres on the first persisted message.
	useEffect(() => {
		if (!threadId) navigate(`/chat/${crypto.randomUUID()}`, { replace: true });
	}, [threadId, navigate]);

	const providers = useMemo(() => data?.providers ?? [], [data?.providers]);
	const flatModels = useMemo(
		() =>
			providers.flatMap((p) =>
				p.models.map((m) => ({
					provider: p.id,
					providerName: p.name,
					model: m
				}))
			),
		[providers]
	);

	const [selection, setSelection] = useLocalStorage<Selection | null>(
		'chat-model-selection',
		null
	);
	const [effort, setEffort] = useLocalStorage<string | null>(
		'chat-reasoning-effort',
		null
	);
	const [centered, setCentered] = useLocalStorage<boolean>(
		'chat-centered-layout',
		true
	);
	// Latest live messages, written by the conversation on each render so the
	// header export actions can read them at click time without re-rendering
	// the panel on every streamed token.
	const messagesRef = useRef<readonly UIMessage[]>([]);

	// Clear the export ref on thread change so Copy/Download don't carry the
	// previous thread's messages while the new one is loading.
	useEffect(() => {
		messagesRef.current = [];
	}, [threadId]);

	function exportMarkdown(): string | null {
		const markdown = threadToMarkdown(messagesRef.current);
		if (!markdown) {
			toast.error('Nothing to export yet');
			return null;
		}
		return markdown;
	}

	function handleCopyMarkdown() {
		const markdown = exportMarkdown();
		if (markdown === null) return;
		navigator.clipboard
			.writeText(markdown)
			.then(() => toast.success('Thread copied as Markdown'))
			.catch(() => toast.error('Failed to copy to clipboard'));
	}

	function handleDownloadMarkdown() {
		const markdown = exportMarkdown();
		if (markdown === null) return;
		downloadMarkdown(`chat-${threadId ?? 'thread'}.md`, markdown);
	}

	// Initialise the selection from `default_model` (falling back to the first
	// model) once the config has loaded.
	useEffect(() => {
		if (selection || flatModels.length === 0) return;
		const fallback = {
			provider: flatModels[0].provider,
			model: flatModels[0].model.id
		};
		const next =
			data?.default_model &&
			flatModels.some(
				(m) =>
					m.provider === data.default_model?.provider &&
					m.model.id === data.default_model?.model
			)
				? {
						provider: data.default_model.provider,
						model: data.default_model.model
				  }
				: fallback;
		setSelection(next);
	}, [data?.default_model, flatModels, selection, setSelection]);

	// A stale persisted selection (e.g. a model that was removed or renamed
	// server-side) would otherwise send invalid provider/model ids forever.
	// Reset it to let the initialisation effect above pick the default.
	useEffect(() => {
		if (!selection || flatModels.length === 0) return;
		const isValid = flatModels.some(
			(m) => m.provider === selection.provider && m.model.id === selection.model
		);
		if (!isValid) setSelection(null);
	}, [flatModels, selection, setSelection]);

	const selectedModel: ChatModel | undefined = useMemo(
		() =>
			flatModels.find(
				(m) =>
					m.provider === selection?.provider && m.model.id === selection?.model
			)?.model,
		[flatModels, selection]
	);

	// Keep the effort in sync with the selected model: reset to its default when
	// the model changes, clear it when the model has no reasoning effort.
	useEffect(() => {
		if (!selectedModel?.supports_reasoning_effort) {
			setEffort(null);
			return;
		}
		setEffort(
			selectedModel.default_reasoning_effort ??
				selectedModel.reasoning_efforts[0] ??
				null
		);
	}, [selectedModel, setEffort]);

	return (
		<div className="flex flex-col flex-grow min-h-0">
			<header className="flex items-center justify-between bg-bg-primary gap-2 py-1 px-4 h-9 border-b border-border-primary rounded-t-md">
				<div className="flex items-center gap-2">
					<h1 className="text-text-primary text-[0.75rem] font-semibold leading-[0.875rem]">
						Chat
					</h1>
				</div>
				<div className="flex items-center gap-1">
					<ButtonTw
						size="xss"
						variant="secondary"
						onClick={handleCopyMarkdown}
						title="Copy thread as Markdown"
					>
						<CopyIcon className="mr-1 size-3.5" />
						Copy
					</ButtonTw>
					<ButtonTw
						size="xss"
						variant="secondary"
						onClick={handleDownloadMarkdown}
						title="Download thread as Markdown"
					>
						<DownloadIcon className="mr-1 size-3.5" />
						Download
					</ButtonTw>
					<ButtonTw
						size="xss"
						variant="secondary"
						onClick={() => setCentered((v) => !v)}
						title={
							centered
								? 'Let the thread span the whole width'
								: 'Constrain the thread to a centered column'
						}
					>
						{centered ? (
							<>
								<UnfoldHorizontalIcon className="mr-1 size-3.5" />
								Full Width
							</>
						) : (
							<>
								<FoldHorizontalIcon className="mr-1 size-3.5" />
								Center
							</>
						)}
					</ButtonTw>
				</div>
			</header>
			{isLoading ? (
				<div className="flex items-center justify-center flex-grow bg-bg-primary rounded-b-xl text-[0.8125rem] text-text-secondary">
					Loading models…
				</div>
			) : error || flatModels.length === 0 ? (
				<NoModelsState />
			) : selection && threadId ? (
				/*
				 * Remount the thread when the thread id changes, not on model/effort
				 * change. The connection uses dynamic URL getters that read the
				 * current model/effort from the url prop on each request.
				 */
				<ChatThread
					key={threadId}
					threadId={threadId}
					url={chatUrl(selection, effort)}
					centered={centered}
					messagesRef={messagesRef}
					modelControls={{
						providers,
						selection,
						onSelectionChange: setSelection,
						selectedModel,
						effort,
						onEffortChange: setEffort
					}}
				/>
			) : null}
		</div>
	);
}

function NoModelsState() {
	return (
		<div className="flex flex-col items-center justify-center flex-grow gap-3 bg-bg-primary rounded-b-xl text-center px-6">
			<Icon name="Bulb" className="size-10 text-primary" />
			<p className="text-[1rem] font-semibold text-text-primary">
				No chat models configured
			</p>
			<p className="max-w-md text-[0.8125rem] text-text-secondary">
				Ask an admin to create an active <span className="font-mono">ai</span>{' '}
				global configuration listing the available LLM providers and models.
			</p>
		</div>
	);
}

/**
 * Loads the server-owned transcript before mounting the conversation. When the
 * thread is still being answered, the conversation rejoins that run and shows
 * it as it is written. Only if it cannot is the stored transcript asked for
 * again until the run is over.
 */
function ChatThread({
	threadId,
	url,
	centered,
	messagesRef,
	modelControls
}: {
	threadId: string;
	url: string;
	centered: boolean;
	messagesRef: MutableRefObject<readonly UIMessage[]>;
	modelControls: ModelControls;
}) {
	// A brand-new thread has no row yet (404); treat that as an empty history
	// rather than blocking the chat. `isLoading` is only true on the first fetch
	// with no cached data, so a background refetch never re-gates.
	const { data, isLoading, error, refetch } = useGetChatThreadQuery(threadId, {
		refetchOnMountOrArgChange: true
	});
	// The draft lives here, not in the conversation: that one is remounted
	// whenever the server-owned transcript changes under a background run, and
	// a message being typed must outlive it.
	const [input, setInput] = useState('');
	// The run the conversation tried to rejoin and could not: its events are
	// gone, or the server does not serve them.
	const [unjoinedRunId, setUnjoinedRunId] = useState<string | null>(null);
	const activeRunId = data?.active_run_id ?? null;
	const waiting = activeRunId !== null && activeRunId === unjoinedRunId;
	const handleResumeFailed = useCallback(
		() => setUnjoinedRunId(activeRunId),
		[activeRunId]
	);

	useEffect(() => {
		if (!waiting) return;
		const interval = window.setInterval(() => void refetch(), 1000);
		return () => window.clearInterval(interval);
	}, [waiting, refetch]);

	if (isLoading) {
		return (
			<div className="flex items-center justify-center flex-grow bg-bg-primary rounded-b-xl text-[0.8125rem] text-text-secondary">
				Loading conversation…
			</div>
		);
	}

	// A 404 is expected for a new thread; other failures block sending against an
	// unknown server transcript.
	if (error && !is404Error(error)) {
		return <ThreadLoadError error={error} />;
	}

	const initialMessages = (data?.messages ?? []) as UIMessage[];

	return (
		<ChatThreadConversation
			key={`${threadId}:${data?.updated ?? ''}:${
				data?.active_run_id ?? data?.latest_run_status ?? ''
			}`}
			threadId={threadId}
			url={url}
			centered={centered}
			initialMessages={initialMessages}
			initialContextUsage={data?.context_usage ?? null}
			resumeRunId={waiting ? null : activeRunId}
			onResumeFailed={handleResumeFailed}
			backgroundRun={waiting}
			terminalRunStatus={
				data?.active_run_id ? null : data?.latest_run_status ?? null
			}
			input={input}
			onInputChange={setInput}
			messagesRef={messagesRef}
			modelControls={modelControls}
		/>
	);
}

function is404Error(
	error: unknown
): error is { status: number; data: unknown } {
	return (
		typeof error === 'object' &&
		error !== null &&
		'status' in error &&
		(error as { status: number }).status === 404
	);
}

function ThreadLoadError({ error }: { error: unknown }) {
	const message =
		typeof error === 'object' && error !== null && 'status' in error
			? `Server returned ${(error as { status: number }).status}`
			: 'Unable to reach the server. Check your connection and try again.';

	return (
		<div className="flex flex-col items-center justify-center flex-grow gap-3 bg-bg-primary rounded-b-xl text-center px-6">
			<Icon name="Bulb" className="size-10 text-bg-error" />
			<p className="text-[1rem] font-semibold text-text-primary">
				Failed to load conversation
			</p>
			<p className="max-w-md text-[0.8125rem] text-text-secondary">{message}</p>
		</div>
	);
}

/** Live context-meter state: persisted seed, then updated by CUSTOM events. */
interface ContextUsageState {
	tokens: number;
	compacted: boolean;
	contextLimit: number | null | undefined;
}

function initialUsageState(
	usage: ChatContextUsage | null
): ContextUsageState | null {
	if (!usage) return null;
	return {
		tokens: usage.tokens,
		compacted: Boolean(usage.compacted),
		contextLimit: usage.context_limit
	};
}

/**
 * The server ends a run the user stopped with a RUN_ERROR of its own
 * (`bublik.ai.streaming.produce_run`), which is not a failure to report.
 */
function isCancellation(error: Error): boolean {
	return (
		(error as Error & { code?: unknown }).code === 'cancelled' ||
		error.message === 'Run cancelled.'
	);
}

function ChatThreadConversation({
	threadId,
	url,
	centered,
	initialMessages,
	initialContextUsage,
	resumeRunId,
	onResumeFailed,
	backgroundRun,
	terminalRunStatus,
	input,
	onInputChange,
	messagesRef,
	modelControls
}: {
	threadId: string;
	url: string;
	centered: boolean;
	initialMessages: UIMessage[];
	initialContextUsage: ChatContextUsage | null;
	/** The run answering this thread right now, to rejoin and show live. */
	resumeRunId: string | null;
	onResumeFailed: () => void;
	/** A run is going that could not be rejoined: there is nothing to show yet. */
	backgroundRun: boolean;
	terminalRunStatus: string | null;
	input: string;
	onInputChange: (value: string) => void;
	messagesRef: MutableRefObject<readonly UIMessage[]>;
	modelControls: ModelControls;
}) {
	const dispatch = useDispatch();
	// Context meter, seeded from the thread's persisted usage then updated live
	// by the server's CUSTOM events (context usage at run end, compaction
	// mid-run). Resets naturally with the thread remount (key=threadId).
	const [contextUsage, setContextUsage] = useState<ContextUsageState | null>(
		() => initialUsageState(initialContextUsage)
	);
	// Once a live CUSTOM event has been received, prefer it over REST data
	// (which may be stale from a cached response or an in-flight refetch).
	const liveRef = useRef(false);
	// A stale RTK Query cache entry can seed the meter with null/tokens=0 after
	// the server has already persisted real usage; resync from the prop when a
	// fresh detail response arrives, unless a live event arrived first.
	useEffect(() => {
		if (!liveRef.current) {
			setContextUsage(initialUsageState(initialContextUsage));
		}
	}, [initialContextUsage]);

	function handleCustomEvent(
		name: string,
		value: unknown,
		_context: { toolCallId?: string }
	) {
		liveRef.current = true;
		if (name === 'bublik.chat.context_usage') {
			const v = value as {
				tokens?: unknown;
				context_limit?: unknown;
			} | null;
			const tokens = v?.tokens;
			const contextLimit = v?.context_limit;
			if (typeof tokens === 'number') {
				setContextUsage((prev) => ({
					tokens,
					compacted: prev?.compacted ?? false,
					contextLimit:
						typeof contextLimit === 'number' ? contextLimit : prev?.contextLimit
				}));
			}
		} else if (name === 'bublik.chat.compacted') {
			setContextUsage((prev) =>
				prev
					? { ...prev, compacted: true }
					: { tokens: 0, compacted: true, contextLimit: null }
			);
			toast.info(
				'Older messages were summarized to fit the model context; the visible conversation is unaffected.'
			);
		}
	}
	// Same stability trick as urlRef below: the connection object must not be
	// recreated when render state changes, so it reads the handler via a ref.
	const onCustomEventRef = useRef(handleCustomEvent);
	onCustomEventRef.current = handleCustomEvent;
	// Keep the connection stable while model controls update. The server tags
	// every event with its place in the run, so a dropped connection is picked
	// up from the last event received, and a run that is already going is
	// joined from its first.
	const urlRef = useRef(url);
	urlRef.current = url;
	// Whether any event has arrived from the server, and whether the rejoin of
	// `resumeRunId` is still under way.
	const receivedRef = useRef(false);
	const rejoiningRef = useRef(false);
	const connection = useMemo(() => {
		const thread = encodeURIComponent(threadId);
		return fetchServerSentEvents(
			() => `${urlRef.current}&thread=${thread}`,
			() => ({
				credentials: 'include',
				headers: { Accept: 'text/event-stream' }
			})
		);
	}, [threadId]);
	const {
		messages,
		sendMessage,
		reload,
		isLoading,
		error,
		stop,
		status,
		sessionGenerating
	} = useChat({
		threadId,
		connection,
		initialMessages,
		initialResumeSnapshot: resumeRunId
			? { resumeState: { threadId, runId: resumeRunId } }
			: undefined,
		onChunk: () => {
			receivedRef.current = true;
		},
		// The message box is locked while a run is going and nothing here shows
		// a queue, so a send that slips through is dropped, not held for later.
		queue: 'drop',
		// The server persists before RUN_FINISHED; refresh sidebar metadata only.
		onFinish: () => {
			dispatch(bublikAPI.util.invalidateTags([BUBLIK_TAG.Chat]));
		},
		onCustomEvent: onCustomEventRef.current
	});

	// A rejoin that ends without a single event did not reach the run. Say so,
	// so that the thread is waited for instead.
	useEffect(() => {
		if (!resumeRunId) return;
		if (isLoading) {
			rejoiningRef.current = true;
		} else if (rejoiningRef.current && !receivedRef.current) {
			rejoiningRef.current = false;
			onResumeFailed();
		}
	}, [resumeRunId, isLoading, onResumeFailed]);

	// Stopped with the button here. `stop()` cuts the stream before the server's
	// own end-of-run event can arrive, so nothing else would say so.
	const [stopped, setStopped] = useState(false);

	function handleSend(text: string) {
		setStopped(false);
		onInputChange('');
		void sendMessage(text);
	}

	function handleRetry() {
		setStopped(false);
		void reload();
	}

	const [cancelChatRun] = useCancelChatRunMutation();

	// Stopping the browser stream does not stop the server task, so always request
	// cancellation as well. The polling view observes its terminal status.
	function handleStop() {
		void cancelChatRun({ threadId });
		stop();
		setStopped(true);
	}

	// Keep the header's export actions fed with the latest messages (see
	// ChatPanel.messagesRef). Export uses the raw order; only the rendered list
	// regroups trailing reasoning into the next turn.
	messagesRef.current = messages;

	// How the last run ended, when not with an answer. What the server recorded
	// (`terminalRunStatus`) describes the thread as it was loaded: it stops
	// applying once anything has been said since.
	const sinceLoad = messages.length !== initialMessages.length;
	let failure: ChatRunFailure | null = null;
	if (error) {
		failure = isCancellation(error)
			? { kind: 'stopped' }
			: { kind: 'error', message: error.message };
	} else if (stopped) {
		failure = { kind: 'stopped' };
	} else if (!sinceLoad && terminalRunStatus === 'cancelled') {
		failure = { kind: 'stopped' };
	} else if (!sinceLoad && terminalRunStatus === 'error') {
		failure = { kind: 'error', message: 'The run failed in the background.' };
	}

	const { providers, selection, onSelectionChange, selectedModel, effort } =
		modelControls;

	return (
		<ChatConversation
			messages={messages}
			status={status}
			isStreaming={isLoading || sessionGenerating}
			isBackgroundRun={backgroundRun}
			failure={failure}
			centered={centered}
			input={input}
			onInputChange={onInputChange}
			onSend={handleSend}
			onStop={handleStop}
			onRetry={handleRetry}
			tools={
				<>
					<ModelSelect
						providers={providers}
						value={encodeSelection(selection)}
						onValueChange={(v) => onSelectionChange(decodeSelection(v))}
						encode={(provider, model) => encodeSelection({ provider, model })}
					/>
					{selectedModel?.supports_reasoning_effort &&
					selectedModel.reasoning_efforts.length > 0 &&
					effort ? (
						<EffortSelect
							efforts={selectedModel.reasoning_efforts}
							value={effort}
							onValueChange={modelControls.onEffortChange}
						/>
					) : null}
					<ContextUsageIndicator
						tokens={contextUsage?.tokens}
						limit={contextUsage?.contextLimit ?? selectedModel?.limit?.context}
						compacted={contextUsage?.compacted}
					/>
				</>
			}
		/>
	);
}
