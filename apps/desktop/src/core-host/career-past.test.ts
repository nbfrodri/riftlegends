import { type CareerState, careerDispatcher } from "@rift-legends/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	managerClubs,
	playerAwards,
	playerClubs,
	type SeasonDay,
	userClubs,
	worldPoints,
} from "../../../../packages/core/career/career-past";
import { dayOf } from "../../../../packages/core/career/waiting";
import {
	careerFolder,
	client,
	forge,
	playCareer,
	player,
} from "./career.fixtures";
import { frozen, placeFrozen } from "./frozen.fixtures";

// Plan 55, K3 in its part (#2085): what a command reads of the career's past
// from its file is what there was when the day before closed, so a day played
// in one command, in several or with the career reopened halfway reads alike.

const { folder, host } = careerFolder();
const one = careerFolder();
const reopened = careerFolder();
afterEach(() => vi.restoreAllMocks());

/** Everything the readers tell, as text. */
function pastOf(state: CareerState, before: SeasonDay) {
	const { career } = state;
	if (!career) throw new Error("no career");
	const players = career.content.content.players.filter(({ team }) =>
		career.season.season?.graph.teams.has(team),
	);
	return JSON.stringify({
		points: [...worldPoints(state, before)].sort(),
		players: players.map(({ id }) => [
			id,
			playerAwards(state, id, before),
			playerClubs(state, id, before),
		]),
		managers: career.managers.map(({ id }) => [
			id,
			managerClubs(state, id, before),
		]),
		user: userClubs(state, before),
	});
}

/** Reads the past inside every command, before it is saved, as a rule would. */
function readInCommands() {
	const { handle } = careerDispatcher;
	/** What the last command of each day read: the one that closes it. */
	const days = new Map<string, string>();
	let reads = 0;
	vi.spyOn(careerDispatcher, "handle").mockImplementation(
		(session, command) => {
			const handled = handle(session, command);
			const season = handled.session.state.career?.season;
			if (
				handled.response.ok &&
				season?.season &&
				command.kind.startsWith("season.")
			) {
				const before = { year: season.season.year, day: dayOf(season) };
				reads++;
				days.set(
					`${before.year} ${before.day}`,
					pastOf(handled.session.state, before),
				);
			}
			return handled;
		},
	);
	return { days, reads: () => reads };
}

describe("the past a command reads", () => {
	it("is the same with days played whole, in parts or reopened halfway", () => {
		const play = (
			hosts: typeof one,
			batch: number,
			close: Parameters<typeof playCareer>[1]["close"],
		) => {
			const read = readInCommands();
			const { closes } = playCareer(hosts, {
				seed: 5,
				league: 8,
				seasons: 2,
				batch,
				done: () => false,
				close,
			});
			vi.restoreAllMocks();
			return { ...read, closes };
		};
		const whole = play(one, 50, () => false);
		const parts = play(reopened, 1, ({ commands, midDay }) => commands % (midDay ? 3 : 9) === 0);
		expect(parts.closes.midDay).toBeGreaterThan(0);
		expect(parts.reads()).toBeGreaterThan(whole.reads());
		expect([...parts.days]).toEqual([...whole.days]);

		// It told something: titles, awards and points that moved.
		const told = [...whole.days.values()];
		expect(told.at(-1)).toContain('"event":"league"');
		expect(told.at(-1)).toContain('"award":"leagueMvp"');
		expect(told[0]).not.toContain('"event":"league"');
		const points = told.map((text) => JSON.stringify(JSON.parse(text).points));
		expect(new Set(points).size).toBeGreaterThan(10);
	});

	it.each([frozen[0], frozen.at(-1)])(
		"is told of a career an earlier build saved (%s)",
		(name) => {
			if (!name) throw new Error("no frozen career");
			const game = client(host({ packaged: false }));
			const id = placeFrozen(folder(), name);
			expect(game.attempt("career.load", { id }).ok).toBe(true);
			const { days } = readInCommands();
			const { step } = player(forge.team, 1, 50);
			while (step(game));
			const last = JSON.parse([...days.values()].at(-1) ?? "{}");
			expect(last.user).toMatchObject([{ club: forge.team, years: [2026] }]);
			expect(last.points.length).toBeGreaterThan(1);
		},
	);
});
