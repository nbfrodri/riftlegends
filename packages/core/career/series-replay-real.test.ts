import { beforeAll, expect, it } from "vitest";
import type { SeasonSession } from "../competition/handlers";
import { gamesOf } from "../competition/recorded-games";
import { playDay } from "../competition/season-day";
import {
	closedSeriesMatch,
	type SeriesRecord,
	seriesMatch,
} from "../competition/season-records";
import { projectSchedule } from "../competition/season-views";
import { indexContent } from "../content/content-index";
import { QueryRejection } from "../server/dispatcher";
import type { Career } from "./career";
import { careerCore } from "./career.fixtures";
import type { Move } from "./history";
import { withRosterMoves } from "./rosters";

// #1595 with the real content, seed 7, as a career saved before #2143 copied
// it: some of its clubs have a pair of the chemistry with a player who is not
// their starter. It never counts, whoever has moved since.

const DAYS = 12;

const running = ({ season }: SeasonSession) => {
	if (!season) throw new Error("no season");
	return season;
};

/** `career` after `DAYS` days with series, all of the AI, and their records. */
function playOn(career: Career) {
	let session = career.season;
	const before = running(session).records;
	for (let days = 0; days < DAYS; days++) {
		const day = projectSchedule(running(session)).find(
			({ status }) => status !== "played",
		)?.day;
		if (day === undefined) throw new Error("the season ended");
		const played = playDay(session, { day });
		if (!played.ok) throw new Error(JSON.stringify(played.error));
		session = played.state;
	}
	const { records } = running(session);
	return {
		career: { ...career, season: session },
		records: [...records.values()].filter(({ id }) => !before.has(id)),
	};
}

const leaving = (kind: Move["kind"], person: string | undefined): Move => ({
	position: 0,
	year: 2026,
	day: 0,
	person: person ?? null,
	kind,
	from: "Fnatic",
	to: null,
	post: null,
});

/** Gives each club with a substitute jungler or ADC a pair with him. */
function withBenchedPairs(set: Career["content"]): Career["content"] {
	const teams = set.match.teams.map((team) => {
		const benched = set.content.players.find(
			(player) =>
				player.team === team.id &&
				player.sub &&
				(player.role === "jungle" || player.role === "bot"),
		);
		const [first, ...rest] = team.chemistry;
		return benched && first
			? {
					...team,
					chemistry: [{ ...first, a: benched.id, value: 90 }, ...rest],
				}
			: team;
	});
	return { ...set, match: { ...set.match, teams } };
}

/** No player had moved, only one of the staff had, and one player had. */
let still: ReturnType<typeof playOn>;
let staffMoved: ReturnType<typeof playOn>;
let moved: ReturnType<typeof playOn>;

beforeAll(() => {
	const game = careerCore();
	game.send("career.create", { team: "T1", content: "real", seed: 7 });
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	const saved = withBenchedPairs(career.content);
	const { content, match } = saved;
	const season = {
		...running(career.season),
		content: saved,
		humanTeam: undefined,
	};
	still = playOn({
		...career,
		content: saved,
		season: { ...career.season, season },
	});
	const coach = match.staff?.find(({ team }) => team === "Fnatic")?.id;
	staffMoved = playOn(withRosterMoves(still.career, [leaving("staff", coach)]));
	const player = content.players.find(({ team }) => team === "Fnatic")?.id;
	moved = playOn(
		withRosterMoves(staffMoved.career, [leaving("player", player)]),
	);
}, 180_000);

/** The clubs whose copied chemistry names someone who does not start. */
function clubsWithBenchedPair({ content }: Career) {
	const { rosters } = indexContent(content.content);
	return content.match.teams.flatMap(({ id, chemistry }) => {
		const five = new Set(
			[...(rosters.get(id)?.values() ?? [])].map((player) => player.id),
		);
		return chemistry.some(({ a, b }) => !five.has(a) || !five.has(b))
			? [id]
			: [];
	});
}

type Open = (career: Career, record: SeriesRecord, game: number) => unknown;
const inSeason: Open = ({ season }, { id: series }, game) =>
	seriesMatch(season, { series, game });
const closed: Open = ({ content }, record, game) =>
	closedSeriesMatch(content, record, { game });

/** The series of those clubs whose replay is not the one played. */
function wrong(open: Open, career: Career, records: readonly SeriesRecord[]) {
	const clubs = clubsWithBenchedPair(career);
	const own = records.filter(({ teams }) =>
		teams.some((team) => clubs.includes(team)),
	);
	expect(own.length).toBeGreaterThan(7);
	return own.flatMap((record) => {
		const games = record.games.map((_, at) => {
			const view = open(career, record, at + 1);
			return view instanceof QueryRejection ? view.error : view;
		});
		const facts = games.flatMap((view) =>
			"facts" in Object(view) ? (view as { facts: never[] }).facts : [],
		);
		return JSON.stringify(gamesOf(facts)) === JSON.stringify(record.games)
			? []
			: [record.id];
	});
}

it.each([
	["before any move", () => still],
	["after a move of the staff", () => staffMoved],
	["after a move of a player", () => moved],
])(
	"replays a series played %s, also with its season closed",
	(_, of) => {
		const { career, records } = of();
		expect(wrong(inSeason, career, records)).toEqual([]);
		expect(wrong(closed, career, records)).toEqual([]);
	},
	120_000,
);

it("replays the series played before a player moved once he has", () => {
	expect(wrong(inSeason, moved.career, still.records)).toEqual([]);
}, 120_000);

it("finds out how a series was played when its record does not tell", () => {
	const records = moved.records.map(
		({ lineupChemistry: _, ...record }) => record,
	);
	expect(wrong(closed, moved.career, records)).toEqual([]);
}, 120_000);
