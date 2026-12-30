import { z } from "zod";
import { aiContent } from "./draft/ai";
import { checkDuplicates } from "./draft/content-validation";
import { matchContent } from "./draft/match";
import { realFreeAgent } from "./draft/real-free-agents";
import { legend } from "./draft/real-legends";
import { teamId } from "./ids";
import { staffMember } from "./staff";

// The people of a career outside its top leagues (plan 53, #1800): the second
// divisions, the legends and the real free agents. They are apart from the
// clubs and players of the season, so nothing that plays, ranks or trades
// reads them until its own rules take them in.

const { personality, ...player } = aiContent.shape.players.element.omit({
	placeholder: true,
}).shape;

/** A player of the content and of the match in one row. */
const secondDivisionPlayer = z.strictObject({
	...player,
	...matchContent.shape.players.element.shape,
	/** Absent when nobody has estimated it, which is not to be balanced. */
	personality: personality.unwrap().optional(),
});

const secondDivisions = z.strictObject({
	teams: z.array(matchContent.shape.teams.element),
	players: z.array(secondDivisionPlayer),
	staff: z.array(staffMember),
	/** The second-division club that is the academy of a top club. */
	academies: z.array(z.strictObject({ club: teamId, academy: teamId })),
});

export const careerPeople = z
	.strictObject({
		/** The season the second divisions are of; the others say their years. */
		season: z.int().positive(),
		secondDivisions,
		/** As published, without how the pipeline chose them. */
		legends: z.array(
			z.strictObject(legend.shape).omit({ points: true, status: true }),
		),
		/** As published, without a level that ignores the peak of each career. */
		freeAgents: z.array(
			z.strictObject(realFreeAgent.shape).omit({ levelToday: true }),
		),
	})
	.superRefine(({ secondDivisions, legends, freeAgents }, ctx) => {
		const { teams, players, staff, academies } = secondDivisions;
		checkDuplicates(
			ctx,
			"players",
			[...players, ...legends, ...freeAgents],
			({ id }) => id,
		);
		checkDuplicates(ctx, "teams", teams, ({ id }) => id);
		checkDuplicates(ctx, "staff", staff, ({ id }) => id);
		const clubs = new Set(teams.map(({ id }) => id));
		const named = [
			...[...players, ...staff].map(({ team }) => team),
			...academies.map(({ academy }) => academy),
		];
		for (const team of named)
			if (!clubs.has(team))
				ctx.addIssue({ code: "custom", message: `Unknown team: ${team}` });
	});
export type CareerPeople = z.infer<typeof careerPeople>;

interface Named {
	readonly id: string;
}
interface TopLeagues {
	readonly content: { readonly players: readonly Named[] };
	readonly match: {
		readonly teams: readonly Named[];
		readonly staff?: readonly Named[] | undefined;
	};
}

/** Whether nobody is both in a club of the top leagues and outside them. */
export function outsideTopLeagues(
	{ secondDivisions, legends, freeAgents }: CareerPeople,
	{ content, match }: TopLeagues,
): boolean {
	const apart = (top: readonly Named[], ...others: (readonly Named[])[]) => {
		const ids = new Set(top.map(({ id }) => id));
		return others.every((people) => people.every(({ id }) => !ids.has(id)));
	};
	return (
		apart(content.players, secondDivisions.players, legends, freeAgents) &&
		apart(match.teams, secondDivisions.teams) &&
		apart(match.staff ?? [], secondDivisions.staff)
	);
}
