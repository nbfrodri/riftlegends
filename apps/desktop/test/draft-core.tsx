import {
	CONTRACT_VERSION,
	type DraftView,
	draftCommands,
	type OddsView,
	parseCommand,
	ROLES,
	type Side,
	staffId,
	type WinChance,
} from "@rift-legends/contracts";
import {
	draftDispatcher,
	draftStateWith,
	loadRealContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	QueryRejection,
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

type FixtureView = Pick<DraftView, "game" | "phase"> & {
	readonly turn: Pick<NonNullable<DraftView["turn"]>, "team" | "action"> | null;
	readonly choices: readonly unknown[];
};

/** The core's draft view, as the fixture reads it after each command. */
type CoreDraftView = NonNullable<
	Exclude<
		ReturnType<(typeof draftDispatcher.handlers.queries)["draft.view"]>,
		QueryRejection
	>
>;

type AdvanceDraft = (view: CoreDraftView) => {
	kind: string;
	payload: object;
} | null;

/** Choose fixture sides explicitly, then let the coaches draft. */
export function nextDraftStep(
	view: FixtureView,
	side: "blue" | "red" = "blue",
	order: "first" | "last" = "last",
) {
	return view.phase === "side" && view.turn
		? {
				kind: "side.choose",
				payload: {
					team: view.turn.team,
					choice: view.choices.length ? order : side,
				},
			}
		: { kind: "draft.ai", payload: {} };
}

/**
 * The next step of a series of Forge's user against a coach: Forge takes blue
 * if it can, skips its bans, picks the first free champion and keeps the pick order as
 * roles.
 */
export const forgeDraftStep: AdvanceDraft = (view) => {
	if (view.turn?.team !== "forge") return { kind: "draft.ai", payload: {} };
	const team = "forge";
	if (view.turn.action === "side") {
		const { options } = view.turn;
		const choice = options.includes("blue") ? "blue" : options[0];
		return { kind: "side.choose", payload: { team, choice } };
	}
	if (view.phase === "roles") {
		const { picks } = view.blue.team === team ? view.blue : view.red;
		return {
			kind: "draft.roles",
			payload: {
				team,
				roles: Object.fromEntries(ROLES.map((role, i) => [role, picks[i]])),
			},
		};
	}
	if (view.turn.action === "ban")
		return { kind: "draft.ban", payload: { team, champion: null } };
	const free = view.availability.find((a) => a.status === "free");
	return { kind: "draft.pick", payload: { team, champion: free?.champion } };
};

/** A range of the analyst Ana, as `odds.view` gives it. */
export const oddsRange = (
	low: number,
	high: number,
	provisional = false,
): WinChance => ({
	kind: "range",
	analyst: staffId.parse("ana"),
	low,
	high,
	provisional,
});

export const oddsAnswer = (view: OddsView) => ({ ok: true as const, view });

/** The real draft dispatcher with the packaged content, behind the renderer's `CoreApi`. */
export function draftCore(
	match = packagedMatchContent,
	draft = packagedDraftContent,
	advanceAfter?: (kind: CoreCommand["kind"]) => AdvanceDraft | undefined,
) {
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
				const advance = advanceAfter?.(command.kind);
				if (advance) {
					const facts: CoreFact[] = [...next.response.facts];
					for (;;) {
						const view = draftDispatcher.handlers.queries["draft.view"](
							session.state,
							{},
						);
						if (view instanceof QueryRejection)
							throw new Error(JSON.stringify(view.error));
						const step = view && advance(view);
						if (!step) break;
						facts.push(...apply(step.kind, step.payload));
					}
					notify(facts);
					return {
						...next.response,
						facts,
						position: session.position,
					} as never;
				}
				notify(next.response.facts);
			}
			return next.response as never;
		}),
		end: async () => ({ ok: true as const }),
		query: vi.fn(async (query) => {
			if (!session) throw new Error("no session");
			if (query.kind === "odds.view") {
				const chance = oddsRange(45, 65);
				const { screen } = query.params as { screen: string };
				return screen === "plan" || screen === "result"
					? oddsAnswer({ before: chance, after: chance, moved: "same" })
					: oddsAnswer({ chance, name: "Ana" });
			}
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
	const apply = (kind: string, payload: unknown) => {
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
		session = next.session;
		return next.response.facts;
	};
	const act = (kind: string, payload: unknown) => {
		const facts = apply(kind, payload);
		outside += facts.length;
		notify(facts);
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
export function sideChoiceFor(
	view: Pick<CoreDraftView, "turn">,
	team: string,
	side: Side,
) {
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
		client = new QueryClient({
			defaultOptions: {
				queries: { retry: false },
				mutations: { retry: false },
			},
		}),
		assets,
		content = "fictional",
		aiPace: pace = "fast",
		advanceAfter,
	}: {
		client?: QueryClient;
		assets?: AssetsApi;
		content?: "real" | "fictional";
		aiPace?: AiPace;
		advanceAfter?: Parameters<typeof draftCore>[2];
	} = {},
) {
	aiPace.set(pace);
	window.history.replaceState(
		null,
		"",
		content === "fictional" ? "?content=fictional" : "/",
	);
	const core = draftCore(match, draft, advanceAfter);
	const i18n = await createI18n(locale);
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
