import {
	CONTRACT_VERSION,
	type MatchPreview,
	type MatchView,
} from "@rift-legends/contracts";
import {
	cleanup,
	configure,
	fireEvent,
	screen,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef } from "react";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { useFacts } from "../src/renderer/core";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import { PageHeader } from "../src/renderer/draft/page-header";
import {
	DraftSessionProvider,
	useDraftSession,
} from "../src/renderer/draft/session";
import { draftStages, stageOf } from "../src/renderer/draft/stages";
import { TurnControls } from "../src/renderer/draft/turn-controls";
import {
	draftCore,
	forgeDraftStep,
	namedDraft,
	nextDraftStep,
	renderWithDraftCore,
	seedNextSeries,
} from "./draft-core";

// The fearless test plays a whole game with the real core.
configure({ asyncUtilTimeout: 10000 });
vi.setConfig({ testTimeout: 20000 });

afterEach(cleanup);

async function startAs(
	user: ReturnType<typeof userEvent.setup>,
	team: "Forge" | "Shoal",
) {
	await screen.findByRole("heading", { level: 1, name: "Set up series" });
	if (team === "Shoal") {
		await user.click(screen.getByRole("combobox", { name: "My team" }));
		await user.click(await screen.findByRole("option", { name: /^Shoal\b/ }));
	}
	seedNextSeries(team === "Forge" ? 7 : 0);
	fireEvent.click(screen.getByRole("button", { name: "Start series" }));
	await screen.findByRole("heading", { level: 1, name: "Side and order" });
}

describe("side choice (U2)", () => {
	test("#1297: in a bracket, game 1's priority reads as the better seed's, not a draw", async () => {
		const user = userEvent.setup();
		const core = await renderWithDraftCore(<DraftScreen />);
		// A quick draft is always drawn: the view says what a bracket's core says.
		const real = core.api.query.getMockImplementation();
		core.api.query.mockImplementation(async (query) => {
			const result = (await real?.(query)) as { ok: boolean; view?: unknown };
			const view = result.view as { priorityBy?: string } | null | undefined;
			return (
				result.ok && view && "priorityBy" in view
					? { ...result, view: { ...view, priorityBy: "seed" } }
					: result
			) as never;
		});
		await startAs(user, "Forge");
		// #1264: the team is a logo named after it, not a name in the text.
		const status = screen.getByText(/is the better seed/);
		expect(within(status).getByRole("img", { name: "Forge" })).toBeTruthy();
		expect(status.textContent?.trim()).toBe(
			"is the better seed and chooses first.",
		);
		expect(screen.queryByText(/won the draw/)).toBeNull();
	});

	test("the draw winner can claim first pick and the opponent chooses the map side", async () => {
		const user = userEvent.setup();
		const core = await renderWithDraftCore(<DraftScreen />);
		await startAs(user, "Forge");
		// #1264: the team is a logo named after it, not a name in the text.
		const status = screen.getByText(/won the draw/);
		expect(within(status).getByRole("img", { name: "Forge" })).toBeTruthy();
		expect(status.textContent?.trim()).toBe("won the draw and chooses first.");
		expect(screen.getAllByRole("radio")).toHaveLength(4);
		const crumb = screen.getByRole("navigation", { name: "You are here" });
		expect(within(crumb).getByText("Side and order")).toBeTruthy();
		// #376: blue and red only for map sides; the draft order is neutral.
		// #871: the side colour is on the map icon, not on a top border.
		const label = (name: string) =>
			screen.getByRole("radio", { name }).closest("label");
		const card = (name: string) => label(name)?.className ?? "";
		const icon = (name: string) =>
			label(name)?.querySelector("svg")?.getAttribute("class") ?? "";
		expect(
			await screen.findByRole("radio", {
				name: "Blue side",
				description: "Blue side gives a small advantage",
			}),
		).toBeTruthy();
		expect(icon("Blue side")).toMatch(/\btext-side-blue\b/);
		expect(icon("Red side")).toMatch(/\btext-side-red\b/);
		for (const choice of ["Blue side", "Red side", "First pick", "Last pick"])
			expect(card(choice)).not.toMatch(/border-(?:t-|side|text)/);
		for (const order of ["First pick", "Last pick"])
			expect(icon(order)).not.toMatch(/side-(?:blue|red)|action/);
		fireEvent.click(screen.getByRole("radio", { name: "First pick" }));
		fireEvent.click(screen.getByRole("button", { name: "Confirm choice" }));
		await screen.findByRole("button", { name: "Go to draft" });
		const choices = within(
			screen.getByRole("list", { name: "Decisions" }),
		).getAllByRole("listitem");
		const mine = choices[0] as HTMLElement;
		const rival = choices[1] as HTMLElement;
		expect(within(mine).getByRole("img", { name: "Forge" })).toBeTruthy();
		expect(mine.textContent).not.toContain("Forge");
		expect(mine.textContent).toContain("First pick");
		expect(within(rival).getByRole("img", { name: "Shoal" })).toBeTruthy();
		expect(rival.textContent).not.toContain("Shoal");
		expect(rival.textContent).toMatch(/(Blue|Red) side/);
		expect(core.sent.find((c) => c.kind === "side.choose")?.payload).toEqual({
			team: "forge",
			choice: "first",
		});
		expect(screen.getByText(/Coach's reason/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Go to draft" }));
		const side = choices[1]?.textContent?.includes("Blue side")
			? "Red"
			: "Blue";
		expect(
			within(
				await screen.findByRole("region", { name: `${side} side Forge` }),
			).getByText("First pick"),
		).toBeTruthy();
		// Only the team column says it; the broadcast header does not repeat it.
		expect(screen.queryByText(`First pick · ${side}`)).toBeNull();
	});

	test("#398: the chosen option's tick uses the success colour", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await startAs(user, "Forge");
		const mark = (name: string) =>
			screen
				.getByRole("radio", { name })
				.closest("label")
				?.querySelector(":scope > svg");
		fireEvent.click(screen.getByRole("radio", { name: "First pick" }));
		expect(mark("First pick")?.classList.contains("lucide-circle-check")).toBe(
			true,
		);
		expect(mark("First pick")?.classList.contains("text-good")).toBe(true);
		expect(mark("Last pick")?.classList.contains("text-good")).toBe(false);
	});

	test("shows the series format and its fearless rule", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await startAs(user, "Forge");

		const series = screen.getByRole("region", { name: "Series" });
		expect(within(series).getByText("Bo3")).toBeTruthy();
		// #680: Bo3 already says how many games win the series.
		expect(within(series).queryByText(/^First to/)).toBeNull();
		expect(screen.queryByText(/base in the (southwest|northeast)/)).toBeNull();
		expect(within(series).getByText("Hard")).toBeTruthy();
		const history = within(series).getByRole("table", { name: "Series recap" });
		expect(
			within(history).getByRole("row", { name: /Game 1 Choosing sides/ }),
		).toBeTruthy();
		expect(within(history).queryByRole("img", { name: "Winner" })).toBeNull();
		// Game 1: nothing is locked yet.
		expect(
			screen.queryByRole("region", { name: "Locked champions" }),
		).toBeNull();
	});

	test("when the rival wins the draw the user gets only the remaining decision", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await startAs(user, "Shoal");
		const radios = await screen.findAllByRole("radio");
		expect(radios).toHaveLength(2);
		const first = within(
			screen.getByRole("list", { name: "Decisions" }),
		).getAllByRole("listitem")[0];
		expect(
			within(first as HTMLElement).getByRole("img", { name: "Forge" }),
		).toBeTruthy();
		const remaining = first?.textContent?.includes("side")
			? ["First pick", "Last pick"]
			: ["Blue side", "Red side"];
		for (const name of remaining)
			expect(screen.getByRole("radio", { name })).toBeTruthy();
		fireEvent.click(radios[1] as HTMLElement);
		fireEvent.click(screen.getByRole("button", { name: "Confirm choice" }));
		await screen.findByRole("button", { name: "Go to draft" });
		const history = screen.getByRole("table", { name: "Series recap" });
		expect(
			within(history).getByRole("img", { name: "Chose side" }),
		).toBeTruthy();
		// The decided map says who has first and who has last pick.
		const row = within(history).getByRole("row", { name: /Game 1/ });
		const [blue, red] = within(row).getAllByRole("cell");
		const teams = [blue, red].map((cell) => ({
			text: cell?.textContent ?? "",
		}));
		expect(
			teams.filter(({ text }) => text.includes("First pick")),
		).toHaveLength(1);
		expect(teams.filter(({ text }) => text.includes("Last pick"))).toHaveLength(
			1,
		);
	});
});

/**
 * The first seed whose game 1 Shoal wins on blue, played as `Driver` plays it,
 * so Forge chooses the sides of game 2 (#904). Searched rather than fixed: a
 * change to the simulation can move the winner of any one seed.
 */
async function seedWhereShoalWinsGame1OnBlue() {
	for (let seed = 0; seed < 100; seed++) {
		const { api } = draftCore(
			undefined,
			undefined,
			advanceToSideChoice(2).advanceAfter,
		);
		await api.open("draft");
		const options = await api.query({
			v: CONTRACT_VERSION,
			kind: "series.options",
			sessionId: 1,
			params: { content: "fictional" },
		});
		if (!options.ok) throw new Error(JSON.stringify(options));
		const { teams, pool } = options.view as {
			teams: readonly { id: string }[];
			pool: unknown;
		};
		const [a, b] = teams.map((team) => team.id);
		await api.send({
			v: CONTRACT_VERSION,
			kind: "series.start",
			sessionId: 1,
			expectedPosition: 0,
			payload: {
				teams: [a, b],
				format: "bo5",
				fearless: "hard",
				timer: false,
				pool,
				seed,
				ai: ["coach", "coach"],
			},
		});
		const game1 = await api.query({
			v: CONTRACT_VERSION,
			kind: "match.view",
			sessionId: 1,
			params: { game: 1 },
		});
		if (!game1.ok) throw new Error(JSON.stringify(game1));
		const facts = (game1.view as MatchView).facts;
		const started = facts.find((fact) => fact.type === "match.started");
		const ended = facts.find((fact) => fact.type === "match.ended");
		if (started?.blue === "shoal" && ended?.winner === "shoal") return seed;
	}
	throw new Error("no seed below 100 where Shoal wins game 1 on blue");
}

let shoalWinsGame1 = 0;
beforeAll(async () => {
	shoalWinsGame1 = await seedWhereShoalWinsGame1OnBlue();
});

/** Plays until the requested side choice, then hands control to its chooser. */
function Driver({
	showResult = false,
	fearless = "hard",
	mineIsChooser = true,
	human = false,
}: {
	showResult?: boolean;
	fearless?: "hard" | "off";
	/** Else the user's team is the other one, second in the series' teams. */
	mineIsChooser?: boolean;
	/** The first team is the user's in the core too, so there is a preview. */
	human?: boolean;
}) {
	const { view, options, send, setMine, mine, present } = useDraftSession();
	const started = useRef(false);
	useEffect(() => {
		if (mine) return;
		if (!view) {
			if (started.current) return;
			started.current = true;
			const [a, b] = options.teams.map((team) => team.id);
			void send("series.start", {
				teams: [a, b],
				format: "bo5",
				fearless,
				timer: false,
				pool: options.pool,
				seed: shoalWinsGame1,
				ai: [human ? null : "coach", "coach"],
			});
		} else if (view.phase === "side" && view.turn) {
			present(showResult ? "result" : null);
			const other = [view.blue.team, view.red.team].find(
				(team) => team !== view.turn?.team,
			);
			setMine(mineIsChooser ? view.turn.team : (other ?? view.turn.team));
		}
	}, [
		view,
		options,
		send,
		setMine,
		mine,
		present,
		showResult,
		fearless,
		mineIsChooser,
		human,
	]);
	return null;
}

/**
 * The core plays every step until the given game's side choice. With
 * `redFirst`, the second decision of each map gives first pick to red (#1264).
 */
function advanceToSideChoice(
	game: number,
	redFirst = false,
): NonNullable<Parameters<typeof renderWithDraftCore>[4]> {
	return {
		advanceAfter: (kind: string) =>
			kind === "series.start"
				? (view) => {
						if (
							view.phase === "over" ||
							(view.game === game && view.phase === "side")
						)
							return null;
						if (view.phase === "result")
							return { kind: "match.play", payload: {} };
						return view.game === 1
							? nextDraftStep(view, "red", redFirst ? "last" : "first")
							: nextDraftStep(view, "blue", redFirst ? "first" : "last");
					}
				: undefined,
	};
}

/** Collects `game.started`, which says who has first pick in each game. */
function FirstPickLog({ log }: { log: Record<number, string> }) {
	useFacts((facts) => {
		for (const fact of facts)
			if (fact.type === "game.started")
				log[fact.game as number] = fact.first as string;
	});
	return null;
}

function Flow() {
	const { view, presentation, mine } = useDraftSession();
	if (!mine) return null;
	const stage = stageOf(view, presentation);
	const Stage = draftStages[stage];
	return (
		<>
			<PageHeader stage={stage}>
				{stage === "side" && <TurnControls />}
			</PageHeader>
			{stage !== "draft" && <Stage />}
		</>
	);
}

// #1499: the user's team stays on the left for the whole series, whatever
// side it plays; each map's side is the colour of its name and lane.
test.each([
	["Blue side", "text-side-blue", "text-side-red"],
	["Red side", "text-side-red", "text-side-blue"],
] as const)(
	"keeps the user's team on the left from map 1's result to map 2's draft (%s)",
	async (choice, forgeColour, shoalColour) => {
		await renderWithDraftCore(
			<DraftSessionProvider>
				<Driver showResult />
				<Flow />
			</DraftSessionProvider>,
			undefined,
			undefined,
			undefined,
			advanceToSideChoice(2),
		);

		// Map 1: Shoal won on blue; Forge, the user's team, played red.
		const score = await screen.findByRole("group", { name: "Series score" });
		const { getByRole, getByText } = within(score);
		const order = () =>
			[...score.querySelectorAll("[data-wins]")].map((lane) =>
				lane.getAttribute("data-wins"),
			);
		expect(getByText("Game 1")).toBeTruthy();
		expect(
			getByRole("img", { name: "Series: Forge 0 to 1 Shoal, best of 5" }),
		).toBeTruthy();
		expect(order()).toEqual(["Forge", "Shoal"]);
		expect(score.textContent).toMatch(/Forge.*0 – 1.*Shoal/);
		expect(getByText("Forge").classList.contains("text-side-red")).toBe(true);
		expect(getByText("Shoal").classList.contains("text-side-blue")).toBe(true);
		// The map's result follows the same order.
		const summary = await screen.findByRole("table", { name: "Team summary" });
		expect(
			within(summary)
				.getAllByRole("columnheader")
				.map((head) => head.textContent),
		).toEqual(["Forge", "Shoal"]);

		// Side choice of map 2: no side yet, the user's team still on the left.
		fireEvent.click(await screen.findByRole("button", { name: "Next game" }));
		expect(getByText("Game 2")).toBeTruthy();
		expect(
			getByRole("img", { name: "Series: Forge 0 to 1 Shoal, best of 5" }),
		).toBeTruthy();
		expect(order()).toEqual(["Forge", "Shoal"]);
		expect(getByText("Forge").className).not.toMatch(/text-side-(blue|red)/);
		expect(getByText("Shoal").className).not.toMatch(/text-side-(blue|red)/);

		fireEvent.click(screen.getByRole("radio", { name: choice }));
		fireEvent.click(screen.getByRole("button", { name: "Confirm choice" }));
		fireEvent.click(await screen.findByRole("button", { name: "Go to draft" }));
		await screen.findByRole("heading", { level: 1, name: "Draft" });

		// Map 2's draft: same order, coloured by the side each team plays now.
		expect(
			getByRole("img", { name: "Series: Forge 0 to 1 Shoal, best of 5" }),
		).toBeTruthy();
		expect(order()).toEqual(["Forge", "Shoal"]);
		expect(getByText("Forge").classList.contains(forgeColour)).toBe(true);
		expect(getByText("Shoal").classList.contains(shoalColour)).toBe(true);
	},
);

test("keeps both sides, the chooser and the winner for each map with fearless off", async () => {
	const firstPicks: Record<number, string> = {};
	const core = await renderWithDraftCore(
		<DraftSessionProvider>
			<FirstPickLog log={firstPicks} />
			<Driver fearless="off" />
			<Flow />
		</DraftSessionProvider>,
		undefined,
		undefined,
		undefined,
		advanceToSideChoice(3, true),
	);
	// Wait for game 3's side choice: the table only then holds games 1 and 2.
	await screen.findByRole("row", { name: /Game 3 Choosing sides/ });
	const history = screen.getByRole("table", { name: "Series recap" });
	expect(
		within(history)
			.getAllByRole("columnheader")
			.map((th) => th.textContent),
	).toEqual(["Map", "Blue", "Red", "Winner"]);
	for (const game of [1, 2]) {
		const result = await core.api.query({
			v: CONTRACT_VERSION,
			kind: "match.view",
			sessionId: 1,
			params: { game },
		});
		if (!result.ok) throw new Error(JSON.stringify(result));
		const facts = (result.view as MatchView).facts;
		const started = facts.find((fact) => fact.type === "match.started");
		const ended = facts.find((fact) => fact.type === "match.ended");
		if (!started || !ended) throw new Error("missing game");
		const row = await within(history).findByRole("row", {
			name: new RegExp(`Game ${game}`),
		});
		const cells = within(row).getAllByRole("cell");
		for (const [index, side] of (["blue", "red"] as const).entries()) {
			const cell = within(cells[index] as HTMLElement);
			// #1264: the team is a logo named after it, and each cell says who
			// had first and last pick, as `game.started` has it.
			const name = started[side] === "forge" ? "Forge" : "Shoal";
			expect(cell.getByRole("img", { name })).toBeTruthy();
			expect(cells[index]?.textContent).not.toContain(name);
			expect(
				cell.getByText(
					firstPicks[game] === started[side] ? "First pick" : "Last pick",
				),
			).toBeTruthy();
			// Red has first pick in both maps: a label read from the side fails.
			expect(firstPicks[game]).toBe(started.red);
			expect(cell.queryByRole("img", { name: "Winner" })).toBeNull();
			expect(Boolean(cell.queryByRole("img", { name: "Chose side" }))).toBe(
				side === (game === 1 ? "red" : "blue"),
			);
		}
		// The winner column carries the winner's logo and no text.
		const winnerCell = cells[2] as HTMLElement;
		expect(
			within(winnerCell).getByRole("img", {
				name: ended.winner === "forge" ? "Forge" : "Shoal",
			}),
		).toBeTruthy();
		expect(winnerCell.textContent).toBe("");
	}
	const pending = within(history).getByRole("row", {
		name: /Game 3 Choosing sides/,
	});
	expect(within(pending).queryAllByRole("img")).toHaveLength(0);
});

describe("side choice with fearless", () => {
	test("shows the champions each team played, greyed, before game 2", async () => {
		const core = await renderWithDraftCore(
			<DraftSessionProvider>
				<Driver />
				<Flow />
			</DraftSessionProvider>,
			"en-US",
			undefined,
			namedDraft,
			advanceToSideChoice(2),
		);
		const locked = await screen.findByRole("region", {
			name: "Locked champions",
		});
		// #376: it fills the column under the decisions, beside the series panel.
		expect(locked.parentElement).toBe(
			screen.getByRole("list", { name: "Decisions" }).parentElement,
		);
		const result = await core.api.query({
			v: CONTRACT_VERSION,
			kind: "match.view",
			sessionId: 1,
			params: { game: 1 },
		});
		if (!result.ok) throw new Error(JSON.stringify(result));
		const ended = (result.view as MatchView).facts.find(
			(f) => f.type === "match.ended",
		);
		if (ended?.type !== "match.ended") throw new Error("no match.ended");

		// #1264: each team's heading is its logo, named after it.
		const headings = within(locked).getAllByRole("heading", { level: 3 });
		expect(headings.map((h) => h.textContent)).toEqual(["", ""]);
		expect(
			headings.map((h) =>
				within(h).getByRole("img").getAttribute("aria-label"),
			),
		).toEqual(expect.arrayContaining(["Forge", "Shoal"]));
		for (const team of ["Forge", "Shoal"]) {
			const list = within(locked).getByRole("list", {
				name: `Played by ${team}`,
			});
			const played = ended.players
				.filter((p) => p.team === team.toLowerCase())
				.map(
					(p) => namedDraft.champions.find((c) => c.id === p.champion)?.name,
				);
			const game1 = await within(list).findByRole("list", {
				name: "Played in game 1",
			});
			expect(within(game1).getAllByRole("listitem")).toHaveLength(5);
			for (const name of played) {
				expect(
					within(game1).getByRole("img", { name: name as string }),
				).toBeTruthy();
			}
		}
		expect(screen.getByText(/lost the last game/)).toBeTruthy();
	});
});

test("the card of the team that lost tells how its coach adapts (#1783)", async () => {
	await renderWithDraftCore(
		<DraftSessionProvider>
			<Driver human />
			<Flow />
		</DraftSessionProvider>,
		"en-US",
		undefined,
		undefined,
		{
			advanceAfter: (kind) =>
				kind === "series.start"
					? (view) => {
							if (view.phase === "result")
								return { kind: "match.play", payload: {} };
							return view.game === 2 ? null : forgeDraftStep(view);
						}
					: undefined,
		},
	);
	const adapts = await screen.findAllByText(/^Coach: \w+ adaptation in /);
	expect(adapts).toHaveLength(1);
	const card = adapts[0]?.closest("li") as HTMLElement;
	// Who lost the last game chooses first.
	expect(within(card).getByText("First decision")).toBeTruthy();
});

test("#2229: what weighs on a team shows under the series table, not in its decision", async () => {
	const core = await renderWithDraftCore(<DraftScreen />, "es-ES");
	// A quick draft opens in the regular season: the view says what a final's says.
	const real = core.api.query.getMockImplementation();
	core.api.query.mockImplementation(async (query) => {
		const result = (await real?.(query)) as { ok: boolean; view?: unknown };
		const view = result.view as MatchPreview | null | undefined;
		if (!result.ok || !view || !("blueSide" in view)) return result as never;
		const player = (handle: string) => ({ id: handle, handle, value: 60 });
		const experience = { best: player("Alfa"), worst: player("Beta") };
		return {
			...result,
			view: {
				...view,
				stage: "final",
				teams: view.teams.map((team) => ({ ...team, experience })),
			},
		} as never;
	});
	await screen.findByRole("heading", { level: 1, name: "Configurar serie" });
	fireEvent.click(screen.getByRole("button", { name: "Empezar serie" }));

	const series = await screen.findByRole("region", { name: "Serie" });
	const reasons = await within(series).findAllByText(
		"Final: pesa la Experiencia",
	);
	expect(reasons).toHaveLength(2);
	for (const team of ["Forge", "Shoal"])
		expect(within(series).getByRole("img", { name: team })).toBeTruthy();
	const decisions = screen.getByRole("list", { name: "Decisiones" });
	expect(within(decisions).queryByText(/Experiencia|Alfa/)).toBeNull();
});

/** The champions each team played in a game, by name, from its match view. */
async function playedIn(
	core: Awaited<ReturnType<typeof renderWithDraftCore>>,
	game: number,
	team: string,
) {
	const result = await core.api.query({
		v: CONTRACT_VERSION,
		kind: "match.view",
		sessionId: 1,
		params: { game },
	});
	if (!result.ok) throw new Error(JSON.stringify(result));
	const ended = (result.view as MatchView).facts.find(
		(f) => f.type === "match.ended",
	);
	if (ended?.type !== "match.ended") throw new Error("no match.ended");
	return ended.players
		.filter((p) => p.team === team)
		.map((p) => namedDraft.champions.find((c) => c.id === p.champion)?.name);
}

test("#434: each locked champion says the game it was played in, grouped by game", async () => {
	const core = await renderWithDraftCore(
		<DraftSessionProvider>
			<Driver />
			<Flow />
		</DraftSessionProvider>,
		"en-US",
		undefined,
		namedDraft,
		advanceToSideChoice(3),
	);
	await screen.findByRole("row", { name: /Game 3 Choosing sides/ });
	const locked = await screen.findByRole("region", {
		name: "Locked champions",
	});
	for (const team of ["forge", "shoal"]) {
		const name = team === "forge" ? "Forge" : "Shoal";
		const list = within(locked).getByRole("list", {
			name: `Played by ${name}`,
		});
		const games = await within(list).findAllByRole("list");
		// In game order, each group under its visible game label.
		expect(games.map((g) => g.getAttribute("aria-label"))).toEqual([
			"Played in game 1",
			"Played in game 2",
		]);
		for (const [i, group] of games.entries()) {
			const game = i + 1;
			expect(group.closest("li")?.textContent).toContain(`Game ${game}`);
			const portraits = within(group).getAllByRole("img");
			expect(portraits.map((p) => p.getAttribute("aria-label"))).toEqual(
				await playedIn(core, game, team),
			);
			for (const portrait of portraits) {
				const trigger = portrait.closest<HTMLElement>("[data-tooltip]");
				expect(trigger?.dataset.tooltip).toBe(`Played in game ${game}`);
				expect(trigger?.dataset.tooltipHeading).toBe(
					portrait.getAttribute("aria-label") ?? "",
				);
			}
		}
	}
});

test("fills the map winner's lane when the user's team is second in the series (career order)", async () => {
	// A season fixture can list the user's team second: the core's wins follow
	// the series' teams, not the user's team.
	await renderWithDraftCore(
		<DraftSessionProvider>
			<Driver showResult mineIsChooser={false} />
			<Flow />
		</DraftSessionProvider>,
		undefined,
		undefined,
		undefined,
		advanceToSideChoice(2),
	);
	const score = await screen.findByRole("group", { name: "Series score" });
	const { getByRole } = within(score);
	// Shoal won game 1 on blue; Forge (red) has no win.
	expect(
		getByRole("img", { name: "Series: Shoal 1 to 0 Forge, best of 5" }),
	).toBeTruthy();
	const won = (team: string) =>
		[
			...(score
				.querySelector(`[data-wins="${team}"]`)
				?.querySelectorAll("[data-won]") ?? []),
		].map((segment) => segment.className);
	expect(won("Shoal")).toEqual([expect.stringMatching(/\bbg-side-blue\b/)]);
	expect(won("Forge")).toEqual([]);
});
