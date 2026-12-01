import { ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { SIM_VERSION } from "../version";
import { seriesMatch } from "./season-records";
import { type Core, core, season } from "./season-human.fixtures";

interface DraftView {
	phase: string;
	turn: { team: string; action: string; options?: string[] } | null;
	blue: { team: string; picks: string[] };
	red: { team: string; picks: string[] };
	availability: { champion: string; status: string }[];
}

/**
 * Plays the user's series with choices the coach AI would not make: the last
 * side option, no bans and the last free champion of the pool.
 */
function playAgainstTheGrain({ send, query }: Core, series: string) {
	const facts = send("season.playSeries", { series, timer: false });
	for (let guard = 0; guard < 400; guard++) {
		if (facts.some(({ type }) => type === "competition.seriesRecorded"))
			return facts;
		const view = query("draft.view", {}) as unknown as DraftView;
		const { turn } = view;
		if (view.phase === "result") facts.push(...send("match.play", {}));
		else if (turn?.team !== "forge") facts.push(...send("draft.ai", {}));
		else if (turn.action === "side")
			facts.push(
				...send("side.choose", {
					team: "forge",
					choice: turn.options?.at(-1),
				}),
			);
		else if (turn.action === "ban")
			facts.push(...send("draft.ban", { team: "forge", champion: null }));
		else if (turn.action === "pick") {
			const free = view.availability.filter(({ status }) => status === "free");
			facts.push(
				...send("draft.pick", {
					team: "forge",
					champion: free.at(-1)?.champion,
				}),
			);
		} else {
			const mine = view.blue.team === "forge" ? view.blue : view.red;
			const roles = Object.fromEntries(
				ROLES.map((role, index) => [role, mine.picks[index]]),
			);
			facts.push(...send("draft.roles", { team: "forge", roles }));
		}
	}
	throw new Error("the series never ended");
}

/** Plays day 0 and then the user's series against the grain; its id and facts. */
function playUserSeries(client: Core) {
	client.send("season.create", season);
	const day = client.send("season.playDay", { day: 0 });
	const pending = day.find(({ type }) => type === "competition.seriesPending");
	const schedule = client.query("competition.schedule", {
		team: "forge",
	}) as unknown as { id: string; day: number }[];
	const id = schedule.find(({ day }) => day === pending?.day)?.id as string;
	expect(id).toBeDefined();
	return { id, facts: playAgainstTheGrain(client, id) };
}

test("#726: the user's series keeps its timeline, whatever the versions", () => {
	const client = core();
	const { id, facts } = playUserSeries(client);
	expect(facts.some(({ type }) => type === "match.event")).toBe(true);
	const state = client.state();
	const season = state.season;
	const record = season?.records.get(id);
	if (!season || !record) throw new Error("record");
	expect(record).not.toHaveProperty("human");
	const games = record.games.length;
	const views = Array.from({ length: games }, (_, i) =>
		client.query("match.view", { game: i + 1 }),
	);
	// After an update the user's series is read as stored, not played again.
	const updated = {
		...state,
		human: undefined,
		season: {
			...season,
			records: new Map(season.records).set(id, {
				...record,
				versions: { sim: SIM_VERSION - 1, content: record.versions.content },
			}),
		},
	};
	views.forEach((view, i) =>
		expect(seriesMatch(updated, { series: id, game: i + 1 })).toEqual(view),
	);
});

test("#649: the user's series detail is the series the user played", () => {
	const client = core();
	client.send("season.create", season);
	const day = client.send("season.playDay", { day: 0 });
	const pending = day.find(({ type }) => type === "competition.seriesPending");
	const schedule = client.query("competition.schedule", {
		team: "forge",
	}) as unknown as { id: string; day: number }[];
	const slot = schedule.find(({ day }) => day === pending?.day);
	expect(slot).toBeDefined();
	const id = slot?.id as string;
	const facts = playAgainstTheGrain(client, id);
	const games = facts.filter(({ type }) => type === "match.ended").length;
	expect(games).toBeGreaterThanOrEqual(2);

	const played = client.query("series.summary", {});
	expect(client.query("season.seriesSummary", { series: id })).toEqual(played);
	for (let game = 1; game <= games; game++)
		expect(client.query("season.matchView", { series: id, game })).toEqual(
			client.query("match.view", { game }),
		);
});
