import {
	CONTRACT_VERSION,
	type MatchView,
	type SeriesSummary,
} from "@rift-legends/contracts";
import { packagedDraftContent } from "@rift-legends/core";
import {
	cleanup,
	configure,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
	DraftSessionProvider,
	useDraftSession,
} from "../src/renderer/draft/session";
import { draftStages, stageOf } from "../src/renderer/draft/stages";
import { namedDraft, nextDraftStep, renderWithDraftCore } from "./draft-core";

// Each test plays whole games with the real core, which takes longer when the suite runs in parallel.
configure({ asyncUtilTimeout: 10000 });
vi.setConfig({ testTimeout: 20000 });

afterEach(cleanup);

/** Starts once per render, including when New series remounts the session. */
function Driver({ started }: { started: { current: boolean } }) {
	const { view, options, send, setMine, present } = useDraftSession();
	useEffect(() => {
		if (view || started.current) return;
		started.current = true;
		const [a, b] = options.teams.map((team) => team.id);
		void send("series.start", {
			teams: [a, b],
			format: "bo3",
			fearless: "off",
			timer: false,
			pool: options.pool,
			seed: 7,
			ai: ["coach", "coach"],
		}).then((ok) => {
			if (!ok) return;
			setMine(a as string);
			present("result");
		});
	}, [view, options, send, setMine, present, started]);
	return null;
}

function Flow() {
	const { view, presentation } = useDraftSession();
	const Stage = draftStages[stageOf(view, presentation)];
	return <Stage />;
}

function renderResult(stop: "game1" | "over") {
	const started = { current: false };
	return renderWithDraftCore(
		<DraftSessionProvider>
			<Driver started={started} />
			<Flow />
		</DraftSessionProvider>,
		"en-US",
		undefined,
		namedDraft,
		{
			advanceAfter: (kind) =>
				kind === "series.start"
					? (view) => {
							if (
								view.phase === "over" ||
								(stop === "game1" && view.game === 2)
							)
								return null;
							if (view.phase === "result")
								return { kind: "match.play", payload: {} };
							return nextDraftStep(view);
						}
					: undefined,
		},
	);
}

type Core = Awaited<ReturnType<typeof renderResult>>;

const ask = async <T,>(core: Core, kind: string, params: object) => {
	const result = await core.api.query({
		v: CONTRACT_VERSION,
		kind,
		sessionId: 1,
		params,
	});
	if (!result.ok) throw new Error(JSON.stringify(result));
	return result.view as T;
};

const ROLES = ["Top", "Jungle", "Mid", "ADC", "Support"];
const handleOf = (id: string) =>
	packagedDraftContent.players.find((p) => p.id === id)?.handle;
const capital = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
const grouped = (n: number) => n.toLocaleString("en-US");

describe("game result (U9)", () => {
	test("shows the winner and every player's stats from match.view", async () => {
		const core = await renderResult("game1");
		const banner = await screen.findByRole("heading", {
			level: 2,
			name: /^Victory for/,
		});
		expect(screen.getByRole("region", { name: "Map 1" })).toBeTruthy();
		fireEvent.click(await screen.findByRole("button", { name: "All stats" }));
		const table = await screen.findByRole("table", { name: "Map 1 stats" });
		// Each team's header row carries the labels over its own players, no global header.
		expect(
			within(table).queryByRole("columnheader", { name: "Player" }),
		).toBeNull();
		for (const name of ["K/D/A", "Gold", "Damage", "Vision"]) {
			expect(
				within(table)
					.getAllByRole("columnheader", { name })[0]
					?.querySelector("svg")
					?.getAttribute("width"),
			).toBe("16");
		}
		// #680: no footnote on the rating; out of 100 is evident.
		expect(
			within(table).getAllByRole("columnheader", { name: "Rating" })[0]
				?.textContent,
		).toBe("Rating");
		expect(screen.queryByText(/out of 100/)).toBeNull();
		// #524: "KP" on screen; screen readers keep the full name.
		expect(
			within(table).getAllByRole("columnheader", { name: "Participation" })[0]
				?.textContent,
		).toContain("KP");
		const match = await ask<MatchView>(core, "match.view", { game: 1 });
		const ended = match.facts.find((f) => f.type === "match.ended");
		if (ended?.type !== "match.ended") throw new Error("no match.ended");

		// The map banner names the winner next to its crest (#1107).
		expect(banner.textContent).toContain(capital(ended.winner));
		expect(
			within(banner).getByRole("img", {
				name: `Victory for ${capital(ended.winner)}`,
				hidden: true,
			}),
		).toBeTruthy();
		// #510: vision uses the scoreboard's eye (Lucide's without the cache);
		// its header is the icon alone, named and in the Caja tooltip, so the
		// champion keeps its room at 1280×720.
		const vision = within(table).getAllByRole("columnheader", {
			name: "Vision",
		})[0] as HTMLElement;
		expect(vision.querySelector("svg")?.getAttribute("class")).toMatch(
			/\blucide-eye\b/,
		);
		expect(within(vision).getByText("Vision").className).toMatch(/\bsr-only\b/);
		expect(
			vision.querySelector<HTMLElement>("[data-tooltip]")?.dataset.tooltip,
		).toBe("Vision");
		const rows = within(table)
			.getAllByRole("row")
			.filter((row) => within(row).queryAllByRole("cell").length > 0);
		expect(rows).toHaveLength(10);
		// #1174: CS comes from the map at the nexus' second, CS/min with a decimal.
		const csOf = new Map(
			match.snapshots.at(-1)?.players.map((p) => [p.player, p.cs]),
		);
		// #1300: the same role on the other team at 15:00, and the kills without assists.
		const at15 = new Map(
			match.snapshots
				.find(({ minute }) => minute === 15)
				?.players.map((p) => [p.player, p.gold]),
		);
		const signed = new Intl.NumberFormat("en-US", {
			signDisplay: "exceptZero",
		});
		const gd15 = (i: number) => {
			const rival = ended.players[(i + 5) % 10]?.player ?? "";
			const mine = at15.get(ended.players[i]?.player ?? "");
			const theirs = at15.get(rival);
			return ended.duration < 900 || mine === undefined || theirs === undefined
				? "—"
				: signed.format(mine - theirs);
		};
		// The seeded map passes 15:00, so the column has real values to check.
		expect(ended.duration).toBeGreaterThanOrEqual(900);
		expect(ended.players.some((_, i) => gd15(i) !== "—")).toBe(true);
		const solo = (player: string) =>
			String(
				match.facts
					.flatMap((f) => (f.type === "match.event" ? f.kills : []))
					.filter((k) => k.killer === player && k.assists.length === 0).length,
			);
		ended.players.forEach((p, i) => {
			const row = rows[i] as HTMLElement;
			const cs = csOf.get(p.player) ?? -1;
			expect(
				within(within(row).getByRole("rowheader")).getByText(
					handleOf(p.player) as string,
				),
			).toBeTruthy();
			const name = namedDraft.champions.find((c) => c.id === p.champion)?.name;
			expect(
				within(row).getByRole("img", { name: name as string }),
			).toBeTruthy();
			expect(within(row).queryByText(name as string)).toBeNull();
			const cells = within(row).getAllByRole("cell");
			const progress = cells.pop();
			if (!progress || p.level === undefined || !p.items)
				throw new Error("Missing final champion progression");
			expect(cells.map((cell) => cell.textContent)).toEqual([
				`${p.kills}/${p.deaths}/${p.assists}`,
				grouped(cs),
				(Math.round((cs * 600) / ended.duration) / 10).toFixed(1),
				grouped(p.gold),
				grouped(p.damage),
				grouped(Math.round((p.damage * 60) / ended.duration)),
				grouped(p.vision),
				`${Math.round(p.participation / 100)} %`,
				gd15(i),
				solo(p.player),
				String(p.rating),
			]);
			const final = within(progress);
			expect(final.getByText(`Lv. ${p.level}`)).toBeTruthy();
			const inventory = final.getByRole("group", {
				name: p.items.length ? "Items" : "No items",
			});
			expect(within(inventory).queryAllByRole("img")).toHaveLength(
				p.items.length,
			);
		});
	});

	// #1082: the gold chart of the map replaces the three decisive disputes.
	test("shows the gold chart of the map, with each team named, instead of the decisive disputes", async () => {
		const core = await renderResult("game1");
		const chart = await screen.findByRole("img", {
			name: /^Gold lead over time/,
		});
		expect(screen.queryByText("Three decisive disputes")).toBeNull();
		expect(
			screen.queryByRole("list", { name: "Decisive disputes" }),
		).toBeNull();
		const match = await ask<MatchView>(core, "match.view", { game: 1 });
		const started = match.facts.find((f) => f.type === "match.started");
		if (started?.type !== "match.started") throw new Error("no match.started");
		const figure = chart.closest("figure") as HTMLElement;
		// Each team is named on its half of the chart, in its side's colour.
		const blue = within(figure).getByText(capital(started.blue));
		const red = within(figure).getByText(capital(started.red));
		expect(blue.getAttribute("data-side")).toBe("blue");
		expect(red.getAttribute("data-side")).toBe("red");
		// The caption is the lead at the end of the map, from its last snapshot.
		const last = match.snapshots.at(-1);
		if (!last) throw new Error("no snapshots");
		const lead = last.blue.gold - last.red.gold;
		expect(figure.querySelector("figcaption")?.textContent).toContain(
			lead < 0
				? `${capital(started.red)} gold lead`
				: `${capital(started.blue)} gold lead`,
		);
		expect(figure.querySelector("path[data-lead-line]")).toBeTruthy();
	});

	test("says who leads each role and by how much, highlighting gaps only over the threshold", async () => {
		const core = await renderResult("game1");
		const table = await screen.findByRole("table", {
			name: "Differences by role",
		});
		const summary = await ask<SeriesSummary>(core, "series.summary", {});
		const lines = summary.lanes[0]?.lines ?? [];
		// The table can show before its rows load.
		const rows = await waitFor(() => {
			const found = within(table).getAllByRole("row").slice(1);
			expect(found).toHaveLength(5);
			return found;
		});
		lines.forEach((line, i) => {
			const row = rows[i] as HTMLElement;
			expect(row.getAttribute("data-gap")).toBe(String(line.gap));
			const points = Math.abs(line.rating);
			expect(row.textContent).toContain(
				line.rating === 0
					? "Even"
					: `${points} ${points === 1 ? "point" : "points"} above`,
			);
			expect(row.textContent).toContain(
				line.gold === 0
					? "Even"
					: `${grouped(Math.abs(line.gold))} gold more than`,
			);
			expect(row.textContent).not.toMatch(/[+−]\d/);
			expect(points > 15).toBe(line.gap);
		});
		const gaps = lines.flatMap((l, i) => (l.gap ? [ROLES[i]] : []));
		const calm = lines.flatMap((l, i) => (l.gap ? [] : [ROLES[i]]));
		// Four or five roles are called as "every role" or "every role but one" (#339).
		const call =
			gaps.length === 0
				? "No big differences"
				: calm.length === 0
					? "Big difference in every role"
					: calm.length === 1
						? `Big difference in every role but ${calm[0]}`
						: undefined;
		if (call) expect(screen.getByText(call)).toBeTruthy();
		else
			expect(screen.getByText(/^Big difference in /).textContent).toContain(
				gaps[0] as string,
			);
	});

	// #1784 and #2258: told from the user's side, with the chances of its draft.
	test("says why the user's team won or lost and asks what the draft gave", async () => {
		const core = await renderResult("game1");
		const why = await screen.findByRole("region", { name: /^Why / });
		const match = await ask<MatchView>(core, "match.view", { game: 1 });
		const ended = match.facts.find((f) => f.type === "match.ended");
		if (ended?.type !== "match.ended") throw new Error("no match.ended");
		const mine = packagedDraftContent.players[0]?.team;
		expect(
			within(why).getByRole("heading", {
				name: ended.winner === mine ? "Why you won" : /^Why (?!you).+ won$/,
			}),
		).toBeTruthy();
		expect(within(why).getAllByRole("listitem")).toHaveLength(
			ended.decisive.length,
		);
		expect(core.api.query).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "odds.view",
				params: { screen: "result", game: 1 },
			}),
		);
	});

	test("continues to the next game", async () => {
		const user = userEvent.setup();
		await renderResult("game1");
		await screen.findByRole("button", { name: "Next game" });
		expect(screen.queryByRole("button", { name: "New series" })).toBeNull();
		await user.click(await screen.findByRole("button", { name: "Next game" }));
		expect(await screen.findByText(/lost the last game/)).toBeTruthy();
	});
});

describe("series result (U10)", () => {
	test("has a tab per played map and moves between them with the keyboard", async () => {
		const user = userEvent.setup();
		const core = await renderResult("over");
		const full = await screen.findByRole("tab", { name: "Full series" });
		const maps = (await ask<SeriesSummary>(core, "series.summary", {})).lanes
			.length;
		expect(screen.getAllByRole("tab")).toHaveLength(maps + 1);
		expect(full.getAttribute("aria-selected")).toBe("true");

		full.focus();
		await user.keyboard("{ArrowRight}");
		const first = screen.getByRole("tab", { name: "Map 1" });
		expect(first.getAttribute("aria-selected")).toBe("true");
		expect(document.activeElement).toBe(first);
		expect(
			await screen.findByRole("table", { name: "Team summary" }),
		).toBeTruthy();

		await user.keyboard("{End}");
		expect(
			screen
				.getByRole("tab", { name: `Map ${maps}` })
				.getAttribute("aria-selected"),
		).toBe("true");
		await user.keyboard("{Home}");
		expect(full.getAttribute("aria-selected")).toBe("true");
	});

	test("shows the winner and the MVP with their numbers", async () => {
		const core = await renderResult("over");
		await screen.findByRole("tab", { name: "Full series" });
		const mvp = (await ask<SeriesSummary>(core, "series.summary", {})).mvp;
		if (!mvp) throw new Error("no mvp");

		const panel = await screen.findByRole("region", { name: "Series MVP" });
		// #1295: an icon per map, named by champion and map; no flag.
		mvp.champions.forEach((id, i) => {
			const name = namedDraft.champions.find((c) => c.id === id)?.name;
			expect(
				within(panel).getByRole("img", { name: `${name} in map ${i + 1}` }),
			).toBeTruthy();
		});
		expect(panel.textContent).not.toMatch(/ in map /);
		expect(
			within(panel).getByRole("heading", { level: 2 }).textContent,
		).not.toContain(capital(mvp.team));
		// #680: the numbers on the right say it all; no "/ 100" nor a sentence
		// that repeats them, and the series tab needs no "average" note.
		expect(panel.textContent).not.toContain("/ 100");
		expect(panel.textContent).not.toContain("highest average");
		expect(screen.queryByText("Average of all the maps.")).toBeNull();
		expect(panel.textContent).toContain(handleOf(mvp.player));
		expect(panel.textContent).toContain(String(mvp.rating / 10));
		// KDA total as one ratio; the K/D/A is in its tooltip (#1729).
		const per = Math.max(mvp.deaths, 1);
		const ratio =
			Math.floor(((mvp.kills + mvp.assists) * 20 + per) / (2 * per)) / 10;
		expect(panel.textContent).toContain(ratio.toFixed(1));
		expect(
			[...panel.querySelectorAll("[data-tooltip]")].map((e) =>
				e.getAttribute("data-tooltip"),
			),
		).toContain(`${mvp.kills}/${mvp.deaths}/${mvp.assists}`);
		expect(panel.textContent).toContain(
			`${Math.round(mvp.participation / 100)} %`,
		);
		expect(screen.queryByText("Series winner")).toBeNull();
	});

	test("recaps the maps and opens each one from a View button (#376: no arrow icon)", async () => {
		const user = userEvent.setup();
		await renderResult("over");
		await screen.findByRole("tab", { name: "Full series" });
		const recap = await screen.findByRole("table", { name: "Series recap" });
		expect(within(recap).getAllByRole("row").length).toBeGreaterThan(2);
		const button = within(recap).getByRole("button", { name: "View map 1" });
		expect(button.textContent).toBe("View");
		expect(button.querySelector("svg")).toBeNull();
		await user.click(button);
		expect(
			screen.getByRole("tab", { name: "Map 1" }).getAttribute("aria-selected"),
		).toBe("true");
	});

	test("offers no next game, and New series goes back to the setup", async () => {
		const user = userEvent.setup();
		await renderResult("over");
		await screen.findByRole("tab", { name: "Full series" });
		expect(screen.queryByRole("button", { name: "Next game" })).toBeNull();
		await user.click(screen.getByRole("button", { name: "New series" }));
		expect(
			await screen.findByRole("button", { name: "Start series" }),
		).toBeTruthy();
	});
});
