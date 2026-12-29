import type { DirectorLimits, StaffMember } from "@rift-legends/contracts";
import type { Fact } from "./career.fixtures";
import { careerOf, change } from "./market.fixtures";
import { type StaffGame, staffMarket } from "./staff-market.fixtures";

// Careers with a sporting director (plan 30, D1 to D4; #1621): `bo`, the
// assistant of the user's club, who takes the post.

export const appoint = (game: StaffGame) =>
	game.send("staff.assign", {
		team: "forge",
		person: "bo",
		post: { role: "sportingDirector" },
	});

export const instruct = (game: StaffGame, limits: DirectorLimits) =>
	game.send("market.instruct", limits);

export function directorGame(limits: DirectorLimits = {}): StaffGame {
	const game = staffMarket();
	appoint(game);
	if (Object.keys(limits).length) instruct(game, limits);
	return game;
}

export const delegate = (game: StaffGame, target: object) =>
	game.attempt("market.delegate", target);

export const refused = (reason: string) => ({
	ok: false,
	error: { code: "wrong-action", params: { reason } },
});

/** The rounds the user's club has sent. */
export const offersIn = (facts: readonly Fact[]) =>
	facts.filter(
		({ type, from }) => type === "market.offerMade" && from === "forge",
	);

/** Gives `bo` this level as a director. */
export function setDirectorLevel(game: StaffGame, level: number) {
	const { season } = careerOf(game);
	const running = season.season;
	if (!running) throw new Error("no season");
	const { content } = running;
	const skills = { communication: level, reputation: level, analysis: level };
	const taught = <P extends Pick<StaffMember, "id" | "attributes">>(
		staff: readonly P[] = [],
	) =>
		staff.map((member) =>
			member.id === "bo"
				? { ...member, attributes: { ...member.attributes, ...skills } }
				: member,
		);
	const { match, roster } = content;
	const next = {
		...content,
		match: { ...match, staff: taught(match.staff) },
		...(roster && { roster: { ...roster, staff: taught(roster.staff) } }),
	};
	change(game, {
		season: {
			...season,
			season: { ...running, content: next },
		},
	});
}
