import {
	CONTRACT_VERSION,
	type DraftView,
	draftCommands,
	parseCommand,
	type Side,
} from "@rift-legends/contracts";
import {
	draftDispatcher,
	draftStateWith,
	loadRealContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	type SeriesState,
	type Session,
} from "@rift-legends/core";
import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nextProvider } from "react-i18next";
import { vi } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { CareersProvider } from "../src/renderer/careers/careers";
import { CoreProvider } from "../src/renderer/core";
import { type AiPace, aiPace } from "../src/renderer/settings/ai-pace";
import type {
	AssetsApi,
	CoreApi,
	CoreCommand,
	CoreFact,
} from "../src/shared/bridge";
import { noCareers } from "./fake-careers";

/** The real content set, as the core host offers it (plan 11). */
const real = () => {
	const { draft, match, season } = loadRealContent();
	return { content: draft, match, season };
};

/** The real draft dispatcher with the packaged content, behind the renderer's `CoreApi`. */
function draftCore(match = packagedMatchContent, draft = packagedDraftContent) {
	const listeners = new Set<(facts: readonly CoreFact[]) => void>();
	const sent: CoreCommand[] = [];
	let session: Session<SeriesState> | null = null;
	// Facts applied by `act`, which the renderer did not send itself.
	let outside = 0;
	const notify = (facts: readonly CoreFact[]) => {
		for (const listener of [...listeners]) listener(facts);
	};
	const api = {
		open: vi.fn(async (_module) => {
			session = openSession(1, draftStateWith(draft, match, { real }));
			return { ok: true as const, sessionId: 1 };
		}),
		send: vi.fn(async (command: CoreCommand) => {
			sent.push(command);
			const parsed = parseCommand(draftCommands, {
				...command,
				expectedPosition: command.expectedPosition + outside,
			});
			if (!parsed.ok || !session) throw new Error(JSON.stringify(parsed));
			const next = draftDispatcher.handle(session, parsed.command);
			session = next.session;
			if (next.response.ok) {
				outside = 0;
				notify(next.response.facts);
			}
			return next.response as never;
		}),
		end: async () => ({ ok: true as const }),
		query: vi.fn(async (query) => {
			if (!session) throw new Error("no session");
			return draftDispatcher.query(session, query as never);
		}),
		subscribe: (listener: (facts: readonly CoreFact[]) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	} satisfies CoreApi;
	/**
	 * Applies a command as if someone else sent it (an AI turn before #193).
	 * The renderer's next command is shifted by the facts it did not send.
	 */
	const act = (kind: string, payload: unknown) => {
		if (!session) throw new Error("no session");
		const parsed = parseCommand(draftCommands, {
			v: CONTRACT_VERSION,
			kind,
			sessionId: 1,
			expectedPosition: session.position,
			payload,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed));
		const next = draftDispatcher.handle(session, parsed.command);
		if (!next.response.ok) throw new Error(JSON.stringify(next.response));
		outside += next.response.facts.length;
		session = next.session;
		notify(next.response.facts);
	};
	return { api, sent, act };
}

/** Fix the setup's root seed so component tests exercise a known draw. */
export function seedNextSeries(seed = 7) {
	vi.spyOn(crypto, "getRandomValues").mockReturnValueOnce(
		new Uint32Array([seed]),
	);
}

/**
 * The side choice that puts `team` on the map side `side`, or `null` when the
 * turn is not a side choice or only the order is left. A test that reads one
 * side sends it instead of `draft.ai`, so the coaches' preference cannot move
 * the teams.
 */
export function sideChoiceFor(view: DraftView, team: string, side: Side) {
	const turn = view.turn;
	if (turn?.action !== "side") return null;
	const other = side === "blue" ? "red" : "blue";
	const choice = turn.team === team ? side : other;
	return turn.options.includes(choice) ? { team: turn.team, choice } : null;
}

/** Distinct display names reveal places that still render a champion ID. */
export const namedDraft = {
	...packagedDraftContent,
	champions: packagedDraftContent.champions.map((c) => ({
		...c,
		name: `The Unforgotten Guardian of ${c.name}`,
	})),
};

/**
 * Renders `ui` against a real draft core, in a locale (English by default).
 * With `assets`, the asset cache is that fake bridge. The AI takes its short
 * fixed pause, as in the end-to-end tests, unless `aiPace` says otherwise.
 */
export async function renderWithDraftCore(
	ui: ReactElement,
	locale = "en-US",
	match = packagedMatchContent,
	draft = packagedDraftContent,
	{
		assets,
		content = "fictional",
		aiPace: pace = "fast",
	}: {
		assets?: AssetsApi;
		content?: "real" | "fictional";
		aiPace?: AiPace;
	} = {},
) {
	aiPace.set(pace);
	window.history.replaceState(
		null,
		"",
		content === "fictional" ? "?content=fictional" : "/",
	);
	const core = draftCore(match, draft);
	const i18n = await createI18n(locale);
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	const view = render(
		<I18nextProvider i18n={i18n}>
			<QueryClientProvider client={client}>
				<TooltipProvider>
					<CoreProvider api={core.api}>
						<CareersProvider api={noCareers()}>
							{assets ? <AssetsProvider api={assets}>{ui}</AssetsProvider> : ui}
						</CareersProvider>
					</CoreProvider>
				</TooltipProvider>
			</QueryClientProvider>
		</I18nextProvider>,
	);
	return { ...view, ...core, i18n };
}
