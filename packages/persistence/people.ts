// The migration of a career's content copy to plan 53 (#1800): the people
// outside its top leagues, second divisions, legends and real free agents.
// Frozen like the migration, as `staff.ts`: `frozen-people.json` is what a new
// career had when it was written, never the packaged content, which later
// builds may change. The copy keeps its version, so its series still play again.
import { z } from "zod";
import frozen from "./frozen-people.json";

/** An object read as it is: unlike an object schema, it keeps its keys' order. */
const fields = z.record(z.string(), z.unknown());

const rows = z.array(z.looseObject({ id: z.string() }));
/** What the migration reads of the copy. */
const clubsSchema = z.looseObject({
	content: z.looseObject({ players: rows }),
	match: z.looseObject({ teams: rows, staff: rows.optional() }),
});

const idsOf = (people: readonly { readonly id: string }[] = []) =>
	new Set(people.map(({ id }) => id));

/**
 * The frozen people for the clubs and people the copy has: whoever was in one
 * of its clubs stays there, and a club it has is not in a second division.
 */
function peopleFor({ content, match }: z.infer<typeof clubsSchema>) {
	const clubs = idsOf(match.teams);
	const players = idsOf(content.players);
	const staff = idsOf(match.staff);
	const { teams, academies, ...second } = frozen.secondDivisions;
	const inSecond = ({ team }: { readonly team: string }) => !clubs.has(team);
	return {
		season: frozen.season,
		secondDivisions: {
			teams: teams.filter(({ id }) => !clubs.has(id)),
			players: second.players.filter(
				(player) => inSecond(player) && !players.has(player.id),
			),
			staff: second.staff.filter(
				(person) => inSecond(person) && !staff.has(person.id),
			),
			academies: academies.filter(
				({ club, academy }) => clubs.has(club) && !clubs.has(academy),
			),
		},
		legends: frozen.legends.filter(({ id }) => !players.has(id)),
		freeAgents: frozen.freeAgents.filter(({ id }) => !players.has(id)),
	};
}

/**
 * The content copy with the people outside its clubs, if it lacks them. The
 * fictional set, which has no club with an academy, is returned as it is.
 */
export function withPeople(json: string): string {
	const copy = fields.parse(JSON.parse(json));
	if ("people" in copy) return json;
	const read = clubsSchema.safeParse(copy);
	if (!read.success) return json;
	const people = peopleFor(read.data);
	if (people.secondDivisions.academies.length === 0) return json;
	return JSON.stringify({ ...copy, people });
}
