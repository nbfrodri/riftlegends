import { groupBy } from "../awards";
import type { NewsWeek } from "./read";
import {
	eventOf,
	type NewsSource,
	type PlayerId,
	type Story,
	toTeam,
} from "./story";

// The news of who comes and goes: players, head coaches and managers.

const toPlayer = (player: PlayerId) => ({ to: "player", player }) as const;

/** Where someone goes from and to, until the last season of the contract. */
const moveFigure =
	(from: string | null, to: string | null, until: number | undefined) => () =>
		({ kind: "move", from, to, until: until ?? null }) as const;

/** Someone who changes club, always drawn with where from and to. */
interface Move extends Story {
	readonly figure: ReturnType<typeof moveFigure>;
}

const signings = (week: NewsWeek) =>
	week.facts("market.transferred").flatMap((fact): Move[] => {
		const { position, day, player, from, to, fee, untilSeason } = fact;
		// The end of a contract has its own fact.
		if (to === null) return [];
		const template =
			from === null ? "signing" : fee > 0 ? "transfer" : "transferFree";
		return [
			{
				class: "transfer",
				template,
				position,
				day,
				event: eventOf.person(player),
				values: {
					player,
					club: to,
					...(from !== null && { rival: from }),
					...(fee > 0 && { fee }),
				},
				importance: fee > 0 ? 2 : 1,
				link: toPlayer(player),
				figure: moveFigure(from, to, untilSeason),
			},
		];
	});

const departures = (week: NewsWeek) =>
	week
		.facts("contract.expired", "contract.released")
		.flatMap((fact): Move[] => {
			const { type, position, day, player, team: club } = fact;
			// It does not say the post of the staff, whose only news is the coach.
			if (player === undefined) return [];
			return [
				{
					class: "transfer",
					template: type === "contract.expired" ? "expired" : "released",
					position,
					day,
					event: eventOf.person(player),
					values: { player, club },
					importance: 1,
					link: toPlayer(player),
					figure: moveFigure(club, null, undefined),
				},
			];
		});

const coaches = (week: NewsWeek) =>
	week.facts("staff.signed").flatMap((fact): Move[] => {
		const { position, day, person: staff, from, to: club, post } = fact;
		const { untilSeason } = fact.contract;
		if (post.role !== "headCoach") return [];
		return [
			{
				class: "transfer",
				template: from === null ? "coach" : "coachFrom",
				position,
				day,
				event: eventOf.person(staff),
				values: { staff, club, ...(from !== null && { rival: from }) },
				importance: 1,
				link: { to: "staff", staff },
				figure: moveFigure(from, club, untilSeason),
			},
		];
	});

/**
 * Only the last move of each person in the week, the one that says where they
 * are now (N3). Who signs after leaving a club comes from it.
 */
function lastMoves(moves: readonly Move[]): Move[] {
	const byPerson = groupBy(
		[...moves].sort((a, b) => a.position - b.position),
		({ event }) => event,
	);
	return [...byPerson.values()].flatMap((all) => {
		const last = all.at(-1);
		const left = all.at(-2)?.values.club;
		if (!last) return [];
		const { template, values, figure } = last;
		if (template !== "signing" || !left || left === values.club) return [last];
		return [
			{
				...last,
				template: "transferFree",
				values: { ...values, rival: left },
				figure: () => ({ ...figure(), from: left }),
			},
		];
	});
}

export const transfers: NewsSource = {
	facts: [
		"market.transferred",
		"contract.expired",
		"contract.released",
		"staff.signed",
	],
	tell: (week) =>
		lastMoves([...signings(week), ...departures(week), ...coaches(week)]),
};

export const acclaimed: NewsSource = {
	facts: ["career.playersAcclaimed"],
	tell: (week) =>
		week
			.facts("career.playersAcclaimed")
			.flatMap(({ position, day, players }) =>
				players.map(({ player, team: club, level }) => ({
					class: "popularity" as const,
					template: level,
					position,
					subject: player,
					day,
					event: `fame:${player}`,
					values: { player, club },
					importance: level === "legend" ? 3 : 2,
					link: toPlayer(player),
				})),
			),
};

/** A manager by the name the career keeps; one that retired has none. */
const named = ({ career }: NewsWeek, id: string | undefined) => {
	const nick = career.managers.find((manager) => manager.id === id)?.nick;
	return id === undefined || nick === undefined ? undefined : { id, nick };
};

type Change = Pick<Story, "template" | "values" | "importance">;

/** What is told of a club that lost `left` and took `came`, if it did. */
function changeOf(
	week: NewsWeek,
	club: string,
	left: string | undefined,
	came: string | undefined,
): Change {
	const manager = named(week, left);
	const hired = named(week, came);
	if (left === undefined)
		return hired
			? { template: "managerHired", values: { club, hired }, importance: 1 }
			: { template: "managerChanged", values: { club }, importance: 1 };
	if (came === undefined)
		return manager
			? { template: "managerSacked", values: { club, manager }, importance: 2 }
			: { template: "managerGone", values: { club }, importance: 2 };
	return manager && hired
		? {
				template: "managerRelieved",
				values: { club, manager, hired },
				importance: 2,
			}
		: { template: "managerChanged", values: { club }, importance: 2 };
}

/** The sacking and the takeover of a club in a week are one story (N3). */
function benches(week: NewsWeek): Story[] {
	const facts = week
		.facts("career.managerLeft", "career.managerHired")
		// Whom the user replaced is in the user's own story.
		.filter((fact) => !("reason" in fact) || fact.reason === "sacked");
	const clubs = new Set(facts.flatMap(({ team }) => (team ? [team] : [])));
	return [...clubs].flatMap((club) => {
		const own = facts.filter(({ team }) => team === club);
		const [first] = own;
		if (!first) return [];
		const last = (type: (typeof own)[number]["type"]) =>
			own.filter((fact) => fact.type === type).at(-1)?.manager;
		return [
			{
				class: "manager" as const,
				position: first.position,
				subject: club,
				day: first.day,
				event: eventOf.bench(club),
				link: toTeam(club),
				...changeOf(
					week,
					club,
					last("career.managerLeft"),
					last("career.managerHired"),
				),
			},
		];
	});
}

/** The user's own sacking and new club. */
const yours = (week: NewsWeek) =>
	week
		.facts("career.sacked", "career.offerAccepted")
		.flatMap((fact): Story[] => {
			const sacked = fact.type === "career.sacked";
			// The club they had until that fact.
			const club = sacked ? week.clubAt(fact.position - 1) : fact.to;
			if (club === null) return [];
			return [
				{
					class: "manager",
					template: sacked ? "youSacked" : "youJoined",
					position: fact.position,
					day: fact.day,
					// Whoever the club they take had is in this one (N3).
					event: sacked ? `you:${fact.position}` : eventOf.bench(club),
					values: { club },
					importance: 3,
					link: toTeam(club),
					own: true,
				},
			];
		});

export const managers: NewsSource = {
	facts: [
		"career.managerLeft",
		"career.managerHired",
		"career.sacked",
		"career.offerAccepted",
	],
	tell: (week) => [...benches(week), ...yours(week)],
};

export const inDanger: NewsSource = {
	facts: ["career.managerInDanger"],
	tell: (week) =>
		week.facts("career.managerInDanger").map((fact) => {
			const { position, day, team: club, trust: share } = fact;
			const manager = named(week, fact.manager);
			const template = fact.nextMissSacks ? "dangerNext" : "danger";
			return {
				class: "danger",
				template: manager ? template : (`${template}Unnamed` as const),
				position,
				subject: club,
				day,
				event: eventOf.bench(club),
				values: { club, ...(manager && { manager }) },
				importance: 1,
				link: toTeam(club),
				figure: () => ({ kind: "trust" as const, club, share }),
			};
		}),
};
