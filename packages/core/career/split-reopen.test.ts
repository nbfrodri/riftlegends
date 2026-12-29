import { checkSavedCareer } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CareerSetup } from "./career";
import { careerCore, draftTurn, type Fact } from "./career.fixtures";
import { moneyOf } from "./finances.fixtures";
import { projectFacts } from "./projections";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// Plan 14, X1 and A5 (#818), slow group: a career with the real content plays
// its first split and its playoffs, the user's first series drafted and the
// rest handed to the coach. Closed and read back at random points (always at
// the opening meeting, the first pre-series, mid-draft and the split's
// verdict) and played in batches of any size, it gives the same facts and the
// same state as playing whole days without closing.

const TEAM = "T1";
const SEED = 7;

/** Far more commands than the split takes in batches of one series. */
const MAX_COMMANDS = 3_000;

/** Packaged sets that fail: a career read back must use its own copy (P6). */
const missing = () => {
	throw new Error("The packaged content was loaded");
};

/** Where the play is after a command, to close it there. */
interface Point {
	readonly commands: number;
	/** The user's series waits for its choice: the pre-series. */
	readonly preSeries: boolean;
	readonly midDraft: boolean;
	/** The block set the objectives or gave a verdict: a board meeting. */
	readonly meeting: boolean;
}

type Closes = Record<"preSeries" | "midDraft" | "meeting" | "all", number>;

const meets = (facts: readonly Fact[]) =>
	facts.some(
		({ type }) =>
			type === "career.objectivesSet" || type === "career.objectiveResolved",
	);

/**
 * Plays the first split of `TEAM`'s league and its playoffs, to the end of the
 * day of its verdict. `batch` gives each day's command its `maxSeries`; after
 * each command for which `close` holds, the career is saved and read back on a
 * setup with no packaged content, as a new core would.
 */
function playSplit(options: {
	batch: (commands: number) => number | null;
	close: (at: Point) => boolean;
}) {
	const game = careerCore();
	const created = game.send("career.create", { team: TEAM, seed: SEED });
	const facts: Fact[] = [...created];
	const set = created.find(({ type }) => type === "career.objectivesSet");
	const [split] = (set?.objectives ?? []) as { id: string; kind: string }[];
	if (split?.kind !== "placement") throw new Error("no split objective");

	const content = careerContent(game.session().state);
	const setup: CareerSetup = {
		...game.session().state.setup,
		content: { fictional: missing, real: missing },
	};
	const rows = new Map<string, string>();
	let previous = game.session().state;
	let firstSave = true;
	const closes: Closes = { preSeries: 0, midDraft: 0, meeting: 0, all: 0 };
	const reopen = (at: Point) => {
		if (!options.close(at)) return;
		const session = game.session();
		const saved = saveCareer(session.state, firstSave ? undefined : previous);
		for (const { id, record } of saved.series) rows.set(id, record);
		firstSave = false;
		previous = session.state;
		// As the host reads it: checked first (#966).
		const checked = checkSavedCareer(
			parseCareer({
				content,
				state: saved.state,
				series: [...rows].map(([id, record]) => ({ id, record })),
			}),
		);
		if (!checked)
			throw new Error("The saved career is not one this build writes");
		// The facts tell who has changed club, and the money.
		const { moves } = projectFacts(null, facts as never).rows;
		const state = readCareer(
			setup,
			checked,
			undefined,
			facts,
			moves,
			moneyOf(facts),
		);
		game.restore({ id: session.id, position: session.position, state });
		for (const key of ["preSeries", "midDraft", "meeting"] as const)
			if (at[key]) closes[key]++;
		closes.all++;
	};
	reopen({ commands: 0, preSeries: false, midDraft: false, meeting: true });

	let drafted = false;
	let resolved = false;
	let lastDay: number | undefined;
	for (let commands = 1; ; commands++) {
		if (commands > MAX_COMMANDS) throw new Error("The split never ended");
		const season = game.season();
		let block: Fact[];
		if (season?.human && season.human.state.phase !== "over")
			block = draftTurn(game, TEAM) as Fact[];
		else if (season?.season?.pending) {
			const kind = drafted ? "season.simulateSeries" : "season.playSeries";
			drafted = true;
			block = game.send(kind, { series: season.season.pending });
		} else {
			const { day } = game.query("season.overview", {}) as {
				day: number | null;
			};
			if (day === null) throw new Error("The season ended first");
			// The verdict's day is over: every way of playing it stops here.
			if (resolved && day !== lastDay) break;
			lastDay = day;
			const maxSeries = options.batch(commands);
			block = game.send("season.playDay", {
				day,
				...(maxSeries !== null && { maxSeries }),
			});
		}
		facts.push(...block);
		if (
			block.some(
				({ type, objective }) =>
					type === "career.objectiveResolved" && objective === split.id,
			)
		)
			resolved = true;
		const now = game.season();
		const midDraft = !!now?.human && now.human.state.phase !== "over";
		reopen({
			commands,
			preSeries: !midDraft && !!now?.season?.pending,
			midDraft,
			meeting: meets(block),
		});
	}
	const { state } = game.session();
	return {
		facts,
		closes,
		saved: saveCareer(state),
		content: careerContent(state),
		overview: game.query("career.overview", {}),
		drafted,
	};
}

/** Whole days and no closes, played once for every sample. */
let reference: ReturnType<typeof playSplit> | undefined;
const played = () => {
	reference ??= playSplit({ batch: () => null, close: () => false });
	return reference;
};

describe("a career's first split closed and reopened at random points (X1, A5)", () => {
	it("gives the facts and the state of playing on without closing", async () => {
		const expected = played();
		expect(expected.drafted).toBe(true);
		await fc.assert(
			fc.property(
				fc.array(fc.option(fc.integer({ min: 1, max: 4 }), { nil: null }), {
					minLength: 1,
					maxLength: 6,
				}),
				fc.uniqueArray(fc.integer({ min: 1, max: 600 }), { maxLength: 4 }),
				(batches, at) => {
					// The first pre-series, the first point mid-draft and every
					// meeting close the career, plus the commands that `at` names.
					const first = { preSeries: true, midDraft: true };
					const reopened = playSplit({
						batch: (commands) => batches[commands % batches.length] ?? null,
						close: (point) => {
							const forced =
								point.meeting ||
								(point.preSeries && first.preSeries) ||
								(point.midDraft && first.midDraft);
							if (point.preSeries) first.preSeries = false;
							if (point.midDraft) first.midDraft = false;
							return forced || at.includes(point.commands);
						},
					});
					expect(reopened.closes.preSeries).toBeGreaterThan(0);
					expect(reopened.closes.midDraft).toBeGreaterThan(0);
					// The opening meeting and the split's verdict, at least.
					expect(reopened.closes.meeting).toBeGreaterThanOrEqual(2);
					expect(reopened.facts).toEqual(expected.facts);
					expect(reopened.saved).toEqual(expected.saved);
					expect(reopened.content).toBe(expected.content);
					expect(reopened.overview).toEqual(expected.overview);
				},
			),
			{ numRuns: 3 },
		);
	}, 600_000);
});
