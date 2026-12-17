/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */

/**
 * What the assistant is doing in a call to one of the Bublik tools
 * (`bublik.mcp.tools` plus the chat-only `generate_file`), in words a user
 * reads rather than a function name.
 */
const TOOL_LABELS: Record<string, string> = {
	list_projects: 'Listing projects',
	get_project: 'Reading the project',
	list_runs: 'Searching runs',
	list_runs_today: "Listing today's runs",
	get_latest_run_date: 'Finding the latest run date',
	get_run_overview: 'Reading the run overview',
	get_run_leaf_results: 'Reading run results',
	get_run_requirements: 'Reading run requirements',
	get_run_comment: 'Reading the run comment',
	get_run_report_configs: 'Reading report configurations',
	get_result_details: 'Reading result details',
	get_result_artifacts_and_verdicts: 'Reading artifacts and verdicts',
	get_tree_path: 'Locating the result in the run tree',
	get_dashboard: 'Reading the dashboard',
	get_dashboard_today: "Reading today's dashboard",
	get_latest_dashboard_date: 'Finding the latest dashboard date',
	get_log_urls: 'Locating the log',
	get_log_html_url: 'Locating the HTML log',
	get_log_overview: 'Reading the log overview',
	get_log_lines: 'Reading log lines',
	get_log_line: 'Reading a log line',
	get_history: 'Searching history',
	get_history_grouped: 'Searching grouped history',
	get_server_version: 'Checking the server version',
	generate_file: 'Generating a file'
};

export interface ToolDescription {
	label: string;
	/** Whether `label` is one of ours; otherwise it is only the tidied name. */
	known: boolean;
}

/**
 * The label of a tool call. Tools we do not know (those of a remote MCP server
 * from the AI config) keep their own name, with the separators spaced out.
 */
export function describeTool(name: string): ToolDescription {
	// Tool names come from the model and from remote servers: look only at our
	// own entries, never at what an object inherits (`toString`, …).
	if (Object.prototype.hasOwnProperty.call(TOOL_LABELS, name)) {
		return { label: TOOL_LABELS[name], known: true };
	}
	const words = name.replace(/[_-]+/g, ' ').trim();
	return {
		label: words ? words.charAt(0).toUpperCase() + words.slice(1) : name,
		known: false
	};
}
