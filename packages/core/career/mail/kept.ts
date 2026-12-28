import {
	type KeptMail,
	type KeptMessage,
	MAIL_PAGE,
	MAIL_PAGE_FACTS,
	type MailCursor,
} from "@rift-legends/contracts";
import { stageDays } from "../../competition/calendar-windows";
import { splitsOf } from "../../competition/stage-model";
import { max, min } from "../../math/int";
import type { Fact } from "../../server/dispatcher";
import type { Career, CareerState } from "../career";
import { clubContracts } from "../contracts";
import { knownFact, type NewsFact } from "../news/read";
import { openRequests } from "../overview";
import { dayOf } from "../waiting";
import { weekOf } from "../weeks";
import { byNewestMail, type MailRow, type MailThread, rowOf } from "./threads";
import { messageOf } from "./told";
import { waitingMail } from "./waiting";

// The mail to read (plan 56, step 2; #2122): what is over, told from the
// facts at the positions the store keeps, a page at a time.

/** The career's file, as the mail reads it. */
export interface MailFile {
	/** The rows after `before`, the newest first, at most `count`. */
	mailRows(before: MailCursor | undefined, count: number): readonly MailRow[];
	/** The messages of the season that may go on. */
	mailThreads(): readonly MailThread[];
	/** The facts at `positions`, found by them. */
	factsAt(positions: readonly number[]): readonly Fact[];
	/** The first fact of `week`, or of the next one with any. */
	weekStart(year: number, week: number): number | undefined;
}

/** The day the last split of the user's league starts. */
function lastSplitDay({ season, team }: Career) {
	const { season: running } = season;
	const league = running?.graph.teams.get(team)?.competition;
	const format = running?.formats.find(({ id }) => id === league);
	if (!running || !format) return undefined;
	return splitsOf(format)
		.map(([, stages]) =>
			stages
				.map(({ window }) => stageDays(window, running.year).startDay)
				.reduce(min, Number.MAX_SAFE_INTEGER),
		)
		.reduce(max, 0);
}

/**
 * Whose contracts end with the season, once its last split starts, but for
 * those who have asked to renew, which is a message of its own (N4). No fact
 * tells it: it is as new as the first one of that week.
 */
function endingNow(career: Career, file: MailFile): KeptMessage[] {
	const { season } = career.season;
	const day = dayOf(career.season);
	const start = lastSplitDay(career);
	if (!season || career.sacked || start === undefined || day < start) return [];
	const { year } = season;
	const position = file.weekStart(year, weekOf(year, start));
	if (position === undefined) return [];
	const asking = new Set<string>(
		openRequests(career).flatMap(({ kind, player }) =>
			kind === "renew" ? [player] : [],
		),
	);
	const ending = clubContracts(career, career.team).filter(
		({ untilSeason }) => untilSeason === year,
	);
	const players = ending.flatMap((contract) =>
		"player" in contract && !asking.has(contract.player)
			? [contract.player]
			: [],
	);
	const staff = ending.flatMap((contract) =>
		"staff" in contract ? [contract.staff] : [],
	);
	if (!players.length && !staff.length) return [];
	const id = `ending-${year}`;
	return [
		{
			...{ kind: "ending", id, position, news: position, team: career.team },
			...{ year, day: start, over: false, players, staff },
		},
	];
}

type Facted = ReadonlyMap<number, NewsFact>;

/** A message of a page: the facts it needs and how it is told from them. */
interface Entry extends MailCursor {
	readonly facts: MailRow["facts"];
	readonly tell: (facts: Facted) => readonly KeptMessage[];
}

/** The first messages that fit, and always one: both limits are G5's. */
function pageOf(entries: readonly Entry[]) {
	let read = 0;
	const cut = entries.findIndex(({ facts }, index) => {
		read += facts.flat().length;
		return index === MAIL_PAGE || (index > 0 && read > MAIL_PAGE_FACTS);
	});
	return cut < 0 ? entries : entries.slice(0, cut);
}

/** The facts of `page` that this build can read, by their position. */
function factsOf(page: readonly Entry[], file: MailFile): Facted {
	const positions = new Set(page.flatMap(({ facts }) => facts.flat()));
	return new Map(
		file.factsAt([...positions].sort((a, b) => a - b)).flatMap((fact) => {
			const known = knownFact(fact);
			return known ? [[fact.position, known] as const] : [];
		}),
	);
}

/**
 * The `career.keptMail` query: the messages that are over after `before`, or
 * the newest. It reads its facts by position, as many the first year as the
 * tenth (G5).
 */
export function keptMail(
	state: CareerState,
	file: MailFile,
	end: number,
	before?: MailCursor,
): KeptMail | null {
	const { career } = state;
	if (!career) return null;
	const waiting = new Set(waitingMail(state).map(({ id }) => id));
	const threads = file.mailThreads();
	// They asked for more and it can no longer go on: no fact tells it.
	const lapsed = threads
		.filter(
			({ kind, key, matters }) =>
				kind === "talks" &&
				!waiting.has(key) &&
				matters.some(({ turn }) => turn === "user"),
		)
		.map(rowOf);
	const rows = [...lapsed, ...file.mailRows(before, MAIL_PAGE + 1)].map(
		(row): Entry => ({ ...row, tell: (facts) => messageOf(row, facts) }),
	);
	const ending = endingNow(career, file).map(
		(message): Entry => ({ ...message, facts: [], tell: () => [message] }),
	);
	const isNext = (row: MailCursor) => !before || byNewestMail(before, row) < 0;
	const entries = [...ending, ...rows].filter(isNext).sort(byNewestMail);
	const page = pageOf(entries);
	const facts = factsOf(page, file);
	const last = page.at(-1);
	return {
		messages: page.flatMap(({ tell }) => tell(facts)),
		next:
			last && page.length < entries.length
				? { position: last.position, id: last.id }
				: null,
		waiting: Object.fromEntries(
			threads
				.filter(({ key }) => waiting.has(key))
				.map(({ key, news }) => [key, news]),
		),
		end,
	};
}
