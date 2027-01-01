import {
	CONTRACT_VERSION,
	type DraftView,
	draftFacts,
} from "@rift-legends/contracts";
import { QueryClient } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Factors } from "../src/renderer/draft/board/factors";
import { pacing } from "../src/renderer/draft/broadcast/pacing";
import { DraftFlow, DraftScreen } from "../src/renderer/draft/draft-screen";
import {
	resetSeriesViews,
	SeasonSeriesProvider,
} from "../src/renderer/draft/session";
import type { CoreCommand, CoreFact } from "../src/shared/bridge";
import {
	boardFixture,
	confirm,
	firstAvailable,
	startFixtureBoard,
} from "./draft-board-kit";
import {
	nextDraftStep,
	renderWithDraftCore,
	seedNextSeries,
} from "./draft-core";
import { renderInLocale } from "./render-in-locale";

// Plan 59: the coach drafts for the user (#1276) and helps (#2140).

vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => localStorage.clear());
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** In short steps: React renders, and so starts the next turn, between them. */
const advance = async (ms: number) => {
	for (let left = ms; left > 0; left -= 500)
		await act(() => vi.advanceTimersByTimeAsync(Math.min(left, 500)));
};
const handOver = () =>
	screen.getByRole("button", { name: "Let the coach draft" });
const takeBack = () =>
	screen.getByRole("button", { name: "Take back control" });
const forge = () => screen.getByRole("region", { name: "Blue side Forge" });
const bansOf = (side: HTMLElement) =>
	side.querySelectorAll('[data-ban-slot="banned"]').length;
const kinds = (sent: readonly CoreCommand[]) =>
	sent.filter((c) => c.kind.startsWith("draft.")).map((c) => c.kind);
const byCoach = (sent: readonly CoreCommand[]) =>
	sent.filter(
		(c) =>
			c.kind === "draft.ai" && (c.payload as { coach?: true }).coach === true,
	);

async function board(options: Parameters<typeof renderWithDraftCore>[4] = {}) {
	const core = await renderWithDraftCore(
		<DraftScreen />,
		"en-US",
		undefined,
		undefined,
		{ ...boardFixture(), ...options },
	);
	await startFixtureBoard();
	return core;
}

/** The realistic pace never takes longer than this, whatever the coach. */
const SHOWN_MS = 6_100;

describe("handing the draft over (#1276)", () => {
	test("U1: the coach also takes the turn in progress, at the pace of the settings, and the selection goes", async () => {
		const core = await board({ aiPace: "realistic" });
		fireEvent.click(firstAvailable());
		expect(forge().querySelector("[data-ban-preview]")).not.toBeNull();

		vi.useFakeTimers();
		fireEvent.click(handOver());
		await advance(10);

		expect(byCoach(core.sent)).toHaveLength(1);
		// Decided at once, shown later, as the rival's.
		expect(forge().querySelector("[data-ban-preview]")).toBeNull();
		expect(bansOf(forge())).toBe(0);
		expect(screen.queryByRole("button", { name: /^Confirm/ })).toBeNull();
		await advance(SHOWN_MS);
		expect(bansOf(forge())).toBe(1);
	});

	test("U2: taking it back finishes the decision on show and gives the next turn to the user", async () => {
		const core = await board({ aiPace: "realistic" });
		vi.useFakeTimers();
		fireEvent.click(handOver());
		await advance(10);
		expect(byCoach(core.sent)).toHaveLength(1);

		fireEvent.click(takeBack());
		await advance(500);
		// Still on show: neither cut short nor the user's.
		expect(bansOf(forge())).toBe(0);
		expect(confirm().hasAttribute("disabled")).toBe(true);
		await advance(SHOWN_MS);
		expect(bansOf(forge())).toBe(1);

		await advance(SHOWN_MS);
		await advance(SHOWN_MS);
		expect(byCoach(core.sent)).toHaveLength(1);
		expect(
			screen.getByRole("heading", { name: "Choose a champion" }),
		).toBeTruthy();
	});

	test("U2: between two picks in a row, the second one is the user's", async () => {
		const core = await board({ ...boardFixture(true), aiPace: "realistic" });
		vi.useFakeTimers();
		// Forge opens the picks and has the fourth and the fifth.
		fireEvent.click(handOver());
		for (let step = 0; byCoach(core.sent).length < 2; step++) {
			expect(step, "the coach's second pick").toBeLessThan(200);
			await advance(200);
		}
		fireEvent.click(takeBack());
		await advance(2 * SHOWN_MS);

		expect(byCoach(core.sent)).toHaveLength(2);
		expect(screen.getByText("Forge pick B3")).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "Choose a champion" }),
		).toBeTruthy();
	});

	test("handing over during the rival's turn does not cut it short", async () => {
		const core = await board({ aiPace: "realistic" });
		vi.useFakeTimers();
		fireEvent.click(firstAvailable());
		fireEvent.click(confirm());
		await advance(10);
		expect(kinds(core.sent)).toEqual(["draft.ban", "draft.ai"]);

		fireEvent.click(handOver());
		await advance(500);
		expect(kinds(core.sent)).toEqual(["draft.ban", "draft.ai"]);
		expect(byCoach(core.sent)).toHaveLength(0);
		await advance(SHOWN_MS);
		expect(byCoach(core.sent)).toHaveLength(1);
	});

	test("U3: no timer, the pool is only to look at and the cards still open", async () => {
		const core = await renderWithDraftCore(
			<DraftScreen />,
			"en-US",
			undefined,
			undefined,
			boardFixture(),
		);
		await screen.findByRole("heading", { name: "Set up series" });
		fireEvent.click(screen.getByRole("radio", { name: "On" }));
		seedNextSeries();
		fireEvent.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("timer");

		vi.useFakeTimers();
		await advance(pacing.turnMs - 1_000);
		fireEvent.click(handOver());
		expect(screen.queryByRole("timer")).toBeNull();
		const [free] = within(
			screen.getByRole("group", { name: "Champions" }),
		).getAllByRole("button");
		if (!free) throw new Error("no champion");
		fireEvent.click(free);
		expect(free.getAttribute("aria-pressed")).toBe("false");
		fireEvent.keyDown(free, { key: "i" });
		expect(screen.getByRole("region", { name: /^Champion card/ })).toBeTruthy();

		await advance(1_500);
		// One action for that turn, and it was the coach's.
		expect(kinds(core.sent)[0]).toBe("draft.ai");
		expect(kinds(core.sent)).not.toContain("draft.timeout");
	});

	test("U4: the AI panel shows both teams' decisions, each with its team", async () => {
		const core = await board();
		const made: string[] = [];
		core.api.subscribe((facts) => {
			for (const raw of facts) {
				const fact = draftFacts.schema.parse(raw);
				if (fact.type === "ai.decided") made.unshift(fact.team);
			}
		});
		vi.useFakeTimers();
		fireEvent.click(handOver());
		for (let turn = 0; turn < 3; turn++) await advance(pacing.aiPauseMs + 10);

		const names = { forge: "Forge", shoal: "Shoal" } as Record<string, string>;
		const entries = screen
			.getByRole("list", { name: "Decisions, latest first" })
			.querySelectorAll(":scope > li");
		expect(new Set(made)).toEqual(new Set(["forge", "shoal"]));
		expect(entries).toHaveLength(made.length);
		for (const [i, team] of made.entries())
			expect(
				within(entries[i] as HTMLElement).getByRole("img", {
					name: names[team] as string,
				}),
			).toBeTruthy();
	});

	test("U4: the reply its coach expects is the rival's", async () => {
		await board(boardFixture(true));
		const reply = "The reply it expects from the rival";
		vi.useFakeTimers();
		fireEvent.click(handOver());
		for (let turn = 0; turn < 8 && !screen.queryByText(reply); turn++)
			await advance(pacing.aiPauseMs + 10);
		const entry = screen.getAllByText(reply)[0]?.closest("li");
		expect(
			within(entry as HTMLElement).getByRole("img", { name: "Forge" }),
		).toBeTruthy();
	});

	test("the second click of a double click and a held Enter do nothing", async () => {
		const core = await board({ aiPace: "realistic" });
		vi.useFakeTimers();
		fireEvent.click(handOver(), { detail: 1 });
		await advance(120);
		fireEvent.click(takeBack(), { detail: 2 });
		expect(takeBack()).toBeTruthy();
		// The browser clicks again on each repeat unless the key is cancelled.
		const key = { key: "Enter" };
		expect(fireEvent.keyDown(takeBack(), { ...key, repeat: true })).toBe(false);
		expect(fireEvent.keyDown(takeBack(), key)).toBe(true);
		await advance(SHOWN_MS);
		expect(byCoach(core.sent)).toHaveLength(1);
	});

	test("a double click on taking back never confirms the choice that comes under it", async () => {
		const core = await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { name: "Set up series" });
		seedNextSeries();
		fireEvent.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("radiogroup");
		fireEvent.click(handOver(), { detail: 1 });
		fireEvent.click(takeBack(), { detail: 1 });
		fireEvent.click(screen.getByRole("button", { name: "Confirm choice" }), {
			detail: 2,
		});
		await act(async () => {});
		expect(core.sent.map((c) => c.kind)).toEqual(["series.start"]);
	});

	test("taken back before the coach decides, nothing is selected", async () => {
		await board();
		fireEvent.click(firstAvailable());
		fireEvent.click(handOver());
		fireEvent.click(takeBack());
		expect(
			screen.getByRole("heading", { name: "Choose a champion" }),
		).toBeTruthy();
	});

	test("the clock goes on from where it was", async () => {
		const core = await renderWithDraftCore(
			<DraftScreen />,
			"en-US",
			undefined,
			undefined,
			boardFixture(),
		);
		await screen.findByRole("heading", { name: "Set up series" });
		fireEvent.click(screen.getByRole("radio", { name: "On" }));
		seedNextSeries();
		vi.useFakeTimers();
		fireEvent.click(screen.getByRole("button", { name: "Start series" }));
		await advance(10);
		await advance(pacing.turnMs - 5_000);
		const clock = () => screen.getByRole("timer").textContent;
		expect(clock()).toBe("00:05");
		fireEvent.click(handOver());
		await advance(300);
		fireEvent.click(takeBack());
		expect(clock()).toBe("00:05");
		await advance(4_000);
		expect(kinds(core.sent)).toEqual([]);
		await advance(1_100);
		expect(kinds(core.sent)[0]).toBe("draft.timeout");
	});

	/** The core refuses the next command. */
	const reject = (core: Awaited<ReturnType<typeof board>>, code: string) =>
		core.api.send.mockImplementationOnce(
			async () =>
				({
					ok: false,
					error: { code, params: { reason: "disk-full" } },
				}) as never,
		);
	const retry = () => screen.queryByRole("button", { name: "Retry" });
	const dismiss = () =>
		fireEvent.click(screen.getByRole("button", { name: "OK" }));

	test.each(["realistic", "fast"] as const)(
		"%s pace: the turn bar offers to try again a turn of the coach that could not be saved",
		async (aiPace) => {
			const core = await board({ aiPace });
			const bar = () =>
				within(document.querySelector("[data-turn-bar]") as HTMLElement);
			const refused = async () => {
				await advance(SHOWN_MS);
				// The dialog says it aloud: nothing else does.
				expect(screen.queryAllByRole("alert")).toHaveLength(0);
				dismiss();
				await advance(SHOWN_MS);
				expect(bansOf(document.body)).toBe(0);
				expect(bar().getByText("Could not save")).toBeTruthy();
				expect(bar().queryByRole("status")).toBeNull();
				expect(bar().getByRole("button", { name: "Retry" })).toBeTruthy();
				expect(takeBack()).toBeTruthy();
			};
			vi.useFakeTimers();
			reject(core, "save-failed");
			fireEvent.click(handOver());
			await refused();
			// Refused again: the same way out.
			reject(core, "save-failed");
			fireEvent.click(retry() as HTMLElement);
			expect(document.activeElement).toBe(takeBack());
			expect(retry()).toBeNull();
			await refused();

			// Taken back, the turn is the user's and nothing is left to retry.
			fireEvent.click(takeBack());
			expect(retry()).toBeNull();
			expect(screen.queryAllByRole("alert")).toHaveLength(0);
			fireEvent.click(handOver());
			expect(retry()).toBeNull();
			await advance(SHOWN_MS);
			expect(bansOf(document.body)).toBeGreaterThanOrEqual(1);
		},
	);

	test("the rival's refused turn is tried again too, and an error without a dialog is said once", async () => {
		const core = await board();
		vi.useFakeTimers();
		fireEvent.click(firstAvailable());
		fireEvent.click(confirm());
		await advance(10);
		reject(core, "internal-error");
		await advance(pacing.aiPauseMs + 10);
		const alerts = screen.getAllByRole("alert");
		expect(alerts).toHaveLength(1);
		expect(alerts[0]?.closest("[data-turn-bar]")).not.toBeNull();
		expect(screen.queryByRole("button", { name: /^Confirm/ })).toBeNull();
		fireEvent.click(retry() as HTMLElement);
		expect(document.activeElement).toBe(handOver());
		await advance(pacing.aiPauseMs + 10);
		expect(screen.queryAllByRole("alert")).toHaveLength(0);
		expect(bansOf(document.body)).toBe(2);
	});

	test("«Side and order» offers it in its footer", async () => {
		const core = await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { name: "Set up series" });
		seedNextSeries();
		fireEvent.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("radiogroup");
		vi.useFakeTimers();
		reject(core, "save-failed");
		fireEvent.click(handOver());
		await advance(pacing.aiPauseMs + 10);
		dismiss();
		const footer = retry()?.closest("footer") as HTMLElement;
		expect(within(footer).getByText("Could not save")).toBeTruthy();
		fireEvent.click(retry() as HTMLElement);
		expect(document.activeElement).toBe(takeBack());
		await advance(pacing.aiPauseMs + 10);
		expect(byCoach(core.sent)).toHaveLength(1);
	});

	/** Drafted on its own until the roles of `until`; the rival's come first. */
	async function roles(until: "forge" | "shoal") {
		const core = await renderWithDraftCore(
			<DraftScreen />,
			"en-US",
			undefined,
			undefined,
			{
				advanceAfter: (kind) =>
					kind === "series.start"
						? (view) => {
								if (view.phase === "side") return nextDraftStep(view);
								const team = view.turn?.team;
								if (view.phase === "roles" && team === until) return null;
								const own = team === "forge";
								return {
									kind: "draft.ai",
									payload: own ? { coach: true } : {},
								};
							}
						: undefined,
			},
		);
		await screen.findByRole("heading", { name: "Set up series" });
		seedNextSeries();
		vi.useFakeTimers();
		fireEvent.click(screen.getByRole("button", { name: "Start series" }));
		await advance(10);
		expect(
			screen.getByRole("heading", { level: 1, name: "Roles" }),
		).toBeTruthy();
		return core;
	}
	const lineup = () =>
		within(screen.getByRole("region", { name: "Forge lineup" }))
			.getAllByRole("article")
			.map((row) => row.textContent);

	test("roles: handed over and taken back at once keeps the swaps and the focus", async () => {
		const core = await roles("forge");
		const drafted = lineup();
		for (const row of [0, 1])
			fireEvent.click(
				screen.getAllByRole("button", { name: /^Swap/ })[row] as HTMLElement,
			);
		const swapped = lineup();
		expect(swapped).not.toEqual(drafted);

		handOver().focus();
		fireEvent.click(handOver());
		expect(screen.getByText("Forge is assigning roles.")).toBeTruthy();
		expect(document.activeElement).toBe(takeBack());
		fireEvent.click(takeBack());
		expect(document.activeElement).toBe(handOver());
		expect(lineup()).toEqual(swapped);
		fireEvent.click(screen.getByRole("button", { name: "Confirm lineup" }), {
			detail: 2,
		});
		await advance(10);
		expect(kinds(core.sent)).toEqual([]);

		fireEvent.click(handOver());
		await advance(pacing.aiPauseMs + 10);
		expect(byCoach(core.sent)).toHaveLength(1);
	});

	test("roles: a refused turn is tried again from the footer", async () => {
		const core = await roles("shoal");
		reject(core, "save-failed");
		await advance(pacing.aiPauseMs + 10);
		dismiss();
		const footer = retry()?.closest("footer") as HTMLElement;
		expect(within(footer).getByText("Could not save")).toBeTruthy();
		fireEvent.click(retry() as HTMLElement);
		expect(document.activeElement).toBe(handOver());
		await advance(pacing.aiPauseMs + 10);
		expect(kinds(core.sent)).toEqual(["draft.ai"]);
		expect(lineup()).toHaveLength(5);
	});

	test("roles: the draft can be handed over while the rival assigns its own", async () => {
		const core = await roles("shoal");
		expect(screen.getByText("Shoal is assigning roles.")).toBeTruthy();
		fireEvent.click(handOver());
		await advance(pacing.aiPauseMs + 10);
		await advance(pacing.aiPauseMs + 10);
		expect(kinds(core.sent)).toEqual(["draft.ai", "draft.ai"]);
		expect(byCoach(core.sent)).toHaveLength(1);
	});

	test("U9: from side and order, for the whole draft and the next game, until taken back between games", async () => {
		const core = await renderWithDraftCore(<DraftScreen />);
		await screen.findByRole("heading", { name: "Set up series" });
		fireEvent.click(screen.getByRole("radio", { name: "Bo3" }));
		seedNextSeries();
		fireEvent.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("heading", { level: 1, name: "Side and order" });

		vi.useFakeTimers();
		fireEvent.click(handOver());
		expect(screen.queryByRole("radiogroup")).toBeNull();
		await advance(pacing.aiPauseMs + 10);
		await advance(pacing.aiPauseMs + 10);
		// Both coaches say why.
		expect(screen.getAllByText(/^Coach's reason: /)).toHaveLength(2);
		fireEvent.click(screen.getByRole("button", { name: "Go to draft" }));
		// 20 bans and picks, and both teams' roles.
		for (let turn = 0; turn < 23; turn++) await advance(pacing.aiPauseMs + 10);
		expect(
			screen.getByRole("heading", { level: 1, name: "Game plan" }),
		).toBeTruthy();
		expect(byCoach(core.sent)).toHaveLength(12);
		expect(
			core.sent.some((c) =>
				["draft.ban", "draft.pick", "draft.roles", "side.choose"].includes(
					c.kind,
				),
			),
		).toBe(false);
		vi.useRealTimers();

		// The game is played as after any draft.
		const user = userEvent.setup();
		await user.click(screen.getByRole("button", { name: "Play" }));
		await user.click(
			await screen.findByRole("button", { name: /^Skip/ }, { timeout: 10_000 }),
		);
		await user.click(
			await screen.findByRole("button", { name: "View result" }),
		);
		await screen.findByRole("button", { name: "Next game" });
		// Still in charge between games; taken back there, the next side is the user's.
		await user.click(takeBack());
		expect(
			screen.queryByRole("button", { name: "Let the coach draft" }),
		).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Next game" }),
		);
		const before = byCoach(core.sent).length;
		await user.click(screen.getByRole("button", { name: "Next game" }));
		await screen.findByRole("radiogroup", undefined, { timeout: 10_000 });
		expect(byCoach(core.sent)).toHaveLength(before);
	});
});

/** The user's series of a season, as Torneo and the career mount it. */
function SeasonSeries({
	start,
	career,
	children,
}: {
	start: () => Promise<readonly CoreFact[]>;
	career: boolean;
	children?: ReactNode;
}) {
	const position = useRef({ current: 0 });
	const [facts, setFacts] = useState<readonly CoreFact[] | null>(null);
	const [away, setAway] = useState(false);
	const started = useRef(false);
	useEffect(() => {
		if (started.current) return;
		started.current = true;
		void start().then((made) => {
			position.current.current = made.length;
			setFacts(made);
		});
	}, [start]);
	if (!facts) return null;
	return (
		<>
			<button type="button" onClick={() => setAway(!away)}>
				Leave or reopen
			</button>
			{!away && (
				<SeasonSeriesProvider
					sessionId={1}
					position={position.current}
					facts={facts}
					mine="forge"
					inSeason={{
						series: "s",
						crumb: "Season",
						exit: "Back",
						onExit: () => {},
						...(career ? { career: true as const } : {}),
					}}
					onFacts={(more) => setFacts((all) => [...(all ?? []), ...more])}
					onLost={() => {}}
				>
					<DraftFlow />
				</SeasonSeriesProvider>
			)}
			{children}
		</>
	);
}

async function season(
	career: boolean,
	assistant: DraftView["assistant"] = "ready",
	locale = "en-US",
) {
	let core: Awaited<ReturnType<typeof renderWithDraftCore>> | undefined;
	let ready = () => {};
	const mounted = new Promise<void>((resolve) => {
		ready = resolve;
	});
	const start = async () => {
		await mounted;
		if (!core) throw new Error("no core");
		await core.api.open("quick");
		const options = (await core.api.query({
			v: CONTRACT_VERSION,
			kind: "series.options",
			sessionId: 1,
			params: { content: "fictional" },
		})) as unknown as { view: { pool: string[] } };
		const facts: CoreFact[] = [];
		const stop = core.api.subscribe((more) => facts.push(...more));
		const send = async (kind: string, payload: object) => {
			await core?.api.send({
				v: CONTRACT_VERSION,
				kind,
				sessionId: 1,
				expectedPosition: facts.length,
				payload,
			} as CoreCommand);
		};
		await send("series.start", {
			teams: ["forge", "shoal"],
			format: "bo1",
			fearless: "hard",
			timer: false,
			pool: options.view.pool,
			seed: 7,
			ai: [null, "coach"],
		});
		await send("side.choose", { team: "forge", choice: "blue" });
		await send("draft.ai", {});
		stop();
		return facts;
	};
	core = await renderWithDraftCore(
		<SeasonSeries start={start} career={career} />,
		locale,
	);
	const query = core.api.query.getMockImplementation();
	if (career && query) {
		core.api.query.mockImplementation(async (asked) => {
			const answer = await query(asked);
			if (!answer.ok || !answer.view) return answer;
			if (asked.kind === "draft.view")
				Object.assign(answer.view, { assistant });
			if (asked.kind === "draft.advice")
				Object.assign(answer.view, { assistant: { name: "Bo", level: 82 } });
			return answer;
		});
	}
	ready();
	await screen.findByRole("heading", { level: 1, name: "Draft" });
	return core;
}

test("U5: left and reopened in the coach's turn, the draft is at the same step and the user's", async () => {
	const core = await season(true);
	// The rival may open the draft: wait for the user's turn.
	await screen.findByRole("heading", { name: "Choose a champion" });
	const before = bansOf(document.body);
	vi.useFakeTimers();
	fireEvent.click(handOver());
	await advance(pacing.aiPauseMs - 100);
	fireEvent.click(screen.getByRole("button", { name: "Leave or reopen" }));
	await advance(pacing.aiPauseMs * 3);
	fireEvent.click(screen.getByRole("button", { name: "Leave or reopen" }));
	await advance(pacing.aiPauseMs * 3);

	expect(byCoach(core.sent)).toHaveLength(0);
	expect(bansOf(document.body)).toBe(before);
	expect(handOver()).toBeTruthy();
	expect(
		screen.getByRole("heading", { name: "Choose a champion" }),
	).toBeTruthy();
});

describe("asking for help (#2140)", () => {
	const ask = () => screen.getByRole("button", { name: "Ask for help" });
	const help = () => screen.queryByRole("region", { name: /recommends$/ });
	const choices = async () => {
		const list = await waitFor(() =>
			within(help() as HTMLElement).getByRole("list", { name: /recommends$/ }),
		);
		return within(list).getAllByRole("button");
	};
	/** Confirms and lets the rival's pause pass without waiting for it. */
	const toNextTurn = async () => {
		vi.useFakeTimers();
		fireEvent.click(confirm());
		expect(help()).toBeNull();
		await advance(pacing.aiPauseMs + 10);
		vi.useRealTimers();
		expect(screen.getByText("Forge ban 2")).toBeTruthy();
		expect(ask().hasAttribute("disabled")).toBe(false);
	};

	test("U6: three options with their reasons; choosing one only previews it", async () => {
		const user = userEvent.setup();
		const core = await board();
		expect(
			core.api.query.mock.calls.some(([q]) => q.kind === "draft.advice"),
		).toBe(false);
		await user.click(ask());
		const options = await choices();
		expect(options).toHaveLength(3);
		expect(
			within(help() as HTMLElement).getAllByRole("list", { name: "Reasons" }),
		).toHaveLength(3);

		await user.click(options[1] as HTMLElement);
		expect(options[1]?.getAttribute("aria-pressed")).toBe("true");
		const name = options[1]?.querySelector("strong")?.textContent ?? "";
		const preview = forge().querySelector("[data-ban-preview]");
		expect(
			within(preview as HTMLElement).getByRole("img", { name }),
		).toBeTruthy();
		expect(help()).not.toBeNull();
		expect(confirm().hasAttribute("disabled")).toBe(false);
		expect(kinds(core.sent)).toEqual([]);
	});

	test("U6: the three strongest reasons and all against it; the rest in the tooltip", async () => {
		const user = userEvent.setup();
		await renderInLocale(
			<Factors
				action="ban"
				limit={3}
				components={[
					{ key: "synergy", points: 10 },
					{ key: "meta", points: 90 },
					{ key: "sideObjectives", points: 20 },
					{ key: "comfort", points: 70 },
					{ key: "composition", points: 40 },
					{ key: "matchup", points: -15 },
					{ key: "fearlessReserve", points: -30 },
				]}
			/>,
			"en-US",
		);
		const words = (name: string) =>
			within(screen.getByRole("list", { name }))
				.getAllByRole("listitem")
				.map((item) => item.firstElementChild?.textContent);
		expect(words("Reasons")).toEqual([
			"Strength in this patch",
			"Player familiarity",
			"Team balance",
		]);
		expect(words("Against it")).toEqual([
			"Value in later games",
			"Lane matchup",
		]);

		const more = screen.getByText("+2");
		const rest = "Objectives of its map side and Fit with other champions";
		expect(more.getAttribute("aria-description")).toBe(`Reasons. ${rest}`);
		await user.tab();
		expect(document.activeElement).toBe(more);
		expect((await screen.findByRole("tooltip")).textContent).toContain(rest);
	});

	test("a pick without points for its player says they do not play it, in Spanish and English (#2256)", async () => {
		const meta = { key: "meta", points: 90 };
		const against = (name: string) =>
			within(screen.getByRole("list", { name }))
				.getAllByRole("listitem")
				.map((item) => item.textContent);
		const pick = (components: { key: string; points: number }[]) => (
			<Factors action="pick" components={components} />
		);

		await renderInLocale(
			pick([meta, { key: "matchup", points: -15 }]),
			"es-ES",
		);
		expect(against("En contra")).toEqual([
			"No lo juega",
			"Enfrentamiento en líneaPeso bajo",
		]);
		cleanup();
		await renderInLocale(pick([]), "en-US");
		expect(against("Against it")).toEqual(["Doesn’t play it"]);
		cleanup();

		// A main, a champion they play badly, and a ban, which has no player.
		await renderInLocale(pick([meta, { key: "comfort", points: 1 }]), "en-US");
		expect(screen.queryByText("Doesn’t play it")).toBeNull();
		cleanup();
		await renderInLocale(pick([meta, { key: "comfort", points: -9 }]), "en-US");
		expect(against("Against it")).toEqual(["Player familiarityLow weight"]);
		cleanup();
		await renderInLocale(<Factors action="ban" components={[meta]} />, "en-US");
		expect(screen.queryByText("Doesn’t play it")).toBeNull();
	});

	test("U6: the panel closes with the turn, and the next answer is of the next turn", async () => {
		const user = userEvent.setup();
		await board();
		await user.click(ask());
		const first = (await choices()).map((b) =>
			b.getAttribute("data-card-champion"),
		);
		await user.click((await choices())[0] as HTMLElement);
		await toNextTurn();
		expect(help()).toBeNull();

		await user.click(ask());
		const second = (await choices()).map((b) =>
			b.getAttribute("data-card-champion"),
		);
		expect(second).toHaveLength(3);
		expect(second).not.toContain(first[0]);
	});

	test("Escape closes it and gives the focus back; handing over closes it too", async () => {
		const user = userEvent.setup();
		await board();
		await user.click(ask());
		await choices();
		await user.keyboard("{Escape}");
		expect(help()).toBeNull();
		expect(document.activeElement).toBe(ask());

		await user.click(ask());
		await choices();
		await user.click(handOver());
		expect(help()).toBeNull();
		expect(screen.queryByRole("button", { name: "Ask for help" })).toBeNull();
	});

	test("it closes when the turn passes by itself", async () => {
		const user = userEvent.setup();
		const core = await board();
		await user.click(ask());
		await choices();
		vi.useFakeTimers();
		await act(async () =>
			core.act("draft.ban", { team: "forge", champion: null }),
		);
		await advance(pacing.aiPauseMs + 10);
		expect(ask().hasAttribute("disabled")).toBe(false);
		expect(help()).toBeNull();
	});

	test("the answer to an earlier turn is never shown", async () => {
		const user = userEvent.setup();
		const core = await board();
		await user.click(ask());
		await choices();
		await user.click(firstAvailable());
		await toNextTurn();
		const query = core.api.query.getMockImplementation();
		core.api.query.mockImplementation((asked) =>
			asked.kind === "draft.advice"
				? new Promise(() => {})
				: (query as NonNullable<typeof query>)(asked),
		);
		await user.click(ask());
		expect(
			within(help() as HTMLElement).queryByRole("list", {
				name: /recommends$/,
			}),
		).toBeNull();
	});

	test("nor the one of an earlier series", async () => {
		const client = new QueryClient();
		const key = ["core", 1, "draft.advice", {}];
		client.setQueryData(key, { step: 0 });
		await resetSeriesViews(client, 1);
		expect(client.getQueryData(key)).toBeUndefined();
	});

	test("neither the help nor the coach can be asked while the user's own ban is on its way", async () => {
		const core = await board();
		fireEvent.click(firstAvailable());
		core.api.send.mockImplementationOnce(() => new Promise(() => {}));
		fireEvent.click(confirm());
		expect(ask().hasAttribute("disabled")).toBe(true);
		expect(handOver().hasAttribute("disabled")).toBe(true);
	});

	test("a click in the card of an option keeps the help, and Escape gives the focus back to it", async () => {
		const user = userEvent.setup();
		await board();
		await user.click(ask());
		const option = (await choices())[0] as HTMLElement;
		fireEvent.contextMenu(option);
		const card = screen.getByRole("region", { name: /^Champion card/ });
		await user.click(within(card).getAllByRole("heading")[0] as HTMLElement);
		expect(help()).not.toBeNull();
		await user.keyboard("{Escape}");
		expect(document.activeElement).toBe(option);
	});

	test("Torneo still uses the coach", async () => {
		await season(false);
		await screen.findByRole("heading", { name: "Choose a champion" });
		fireEvent.click(ask());
		expect(await choices()).toHaveLength(3);
	});

	test.each([
		[
			"en-US",
			"Ask for help",
			"Choose a champion",
			"Your assistant coach",
			"Uses your staff’s read of the meta",
		],
		[
			"es-ES",
			"Pedir ayuda",
			"Elige un campeón",
			"Tu assistant coach",
			"Lee el meta según tu staff",
		],
	] as const)(
		"U1–U3 (#1626): career advice in %s",
		async (locale, label, turn, title, meta) => {
			const user = userEvent.setup();
			const core = await season(true, "ready", locale);
			await screen.findByRole("heading", { name: turn });
			const button = screen.getByRole("button", { name: label });
			expect(
				core.api.query.mock.calls.some(([q]) => q.kind === "draft.advice"),
			).toBe(false);
			// The note on the meta is not part of the name: it would be read twice.
			const name = new RegExp(`^${title} Bo .*82`);
			const open = async () => {
				await user.click(button);
				const panel = within(await screen.findByRole("region", { name }));
				expect(panel.getByText(meta)).toBeTruthy();
				expect(
					screen.queryByRole("region", { name: new RegExp(meta) }),
				).toBeNull();
				return within(panel.getByRole("list", { name })).getAllByRole("button");
			};
			const first = (await open()).map((b) => b.textContent);
			expect(first.map((text) => text?.[0])).toEqual(["1", "2", "3"]);
			await user.keyboard("{Escape}");
			const options = await open();
			expect(options.map((b) => b.textContent)).toEqual(first);
			const before = kinds(core.sent);
			await user.click(options[1] as HTMLElement);
			expect(document.querySelector("[data-ban-preview]")).not.toBeNull();
			expect(kinds(core.sent)).toEqual(before);
			await user.click(screen.getByRole("button", { name: /^Confirm/ }));
			expect(screen.queryByRole("region", { name })).toBeNull();
		},
	);

	test("#1626: the career's header is whole before the answer, without its name", async () => {
		const user = userEvent.setup();
		const core = await season(true);
		await screen.findByRole("heading", { name: "Choose a champion" });
		const query = core.api.query.getMockImplementation();
		core.api.query.mockImplementation((asked) =>
			asked.kind === "draft.advice"
				? new Promise(() => {})
				: (query as NonNullable<typeof query>)(asked),
		);
		await user.click(ask());
		const panel = screen.getByRole("region", { name: "Your assistant coach" });
		expect(
			within(panel).getByText("Uses your staff’s read of the meta"),
		).toBeTruthy();
		expect(within(panel).queryByRole("list")).toBeNull();
	});

	test.each([
		["none", "en-US", "No assistant coach"],
		["none", "es-ES", "Sin assistant coach"],
		["searching", "en-US", "Your assistant coach is searching for candidates"],
		["searching", "es-ES", "Tu assistant coach está buscando candidatos"],
	] as const)(
		"#1626: with the assistant %s, help says why it is disabled on focus (%s)",
		async (assistant, locale, why) => {
			const core = await season(true, assistant, locale);
			const button = await screen.findByRole("button", {
				name: locale === "en-US" ? "Ask for help" : "Pedir ayuda",
			});
			await waitFor(() =>
				expect(document.querySelector("[data-turn-bar] h2")).not.toBeNull(),
			);
			expect(button.getAttribute("aria-disabled")).toBe("true");
			expect(button.getAttribute("aria-description")).toBe(why);
			button.focus();
			expect((await screen.findByRole("tooltip")).textContent).toContain(why);
			await userEvent.setup().keyboard("{Enter}");
			expect(
				core.api.query.mock.calls.some(([q]) => q.kind === "draft.advice"),
			).toBe(false);
		},
	);
});
