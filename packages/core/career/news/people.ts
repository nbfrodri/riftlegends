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

/** A player who moves, or stays without a club. */
const move = (
	fact: { readonly position: number; readonly day: number },
	player: PlayerId,
	told: Pick<Story, "template" | "importance"> &
		Pick<Story["values"], "club" | "rival" | "fee">,
): Story => {
	const { template, importance, ...values } = told;
	return {
		class: "transfer",
		template,
		position: fact.position,
		day: fact.day,
		event: eventOf.person(player),
		values: { player, ...values },
		importance,
		link: toPlayer(player),
	};
};

const signings = (week: NewsWeek) =>
	week.facts("market.transferred").flatMap((fact): Story[] => {
		const { player, from, to, fee } = fact;
		// The end of a contract has its own fact.
		if (to === null) return [];
		if (from === null)
			return [
				move(fact, player, { template: "signing", importance: 1, club: to }),
			];
		const clubs = { club: to, rival: from };
		return [
			fee > 0
				? move(fact, player, {
						template: "transfer",
						importance: 2,
						...clubs,
						fee,
					})
				: move(fact, player, {
						template: "transferFree",
						importance: 1,
						...clubs,
					}),
		];
	});

const departures = (week: NewsWeek) =>
	week.facts("contract.expired", "contract.released").flatMap((fact) => {
		const { type, player, team: club } = fact;
		// It does not say the post of the staff, whose only news is the coach.
		if (player === undefined) return [];
		const template = type === "contract.expired" ? "expired" : "released";
		return [move(fact, player, { template, importance: 1, club })];
	});

const coaches = (week: NewsWeek) =>
	week.facts("staff.signed").flatMap((fact): Story[] => {
		const { position, day, person: staff, from, to: club, post } = fact;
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
			},
		];
	});

export const transfers: NewsSource = {
	facts: [
		"market.transferred",
		"contract.expired",
		"contract.released",
		"staff.signed",
	],
	tell: (week) => [...signings(week), ...departures(week), ...coaches(week)],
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
					event: `you:${fact.position}`,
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
			const { position, day, team: club } = fact;
			const manager = named(week, fact.manager);
			return {
				class: "danger",
				template: manager ? "danger" : "dangerUnnamed",
				position,
				subject: club,
				day,
				event: eventOf.bench(club),
				values: { club, ...(manager && { manager }) },
				importance: 1,
				link: toTeam(club),
			};
		}),
};
