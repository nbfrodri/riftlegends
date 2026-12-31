import {
	type CareerPeople,
	careerPeople,
	outsideTopLeagues,
} from "@rift-legends/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import {
	loadRealCareerContent,
	loadRealContent,
	loadRealExhibitionContent,
} from "../content";
import freeAgents from "../content/real/free-agents.json";
import legends from "../content/real/legends.json";
import secondPlayers from "../content/real/second-division-players.json";
import secondTeams from "../content/real/second-division-teams.json";
import { careerCore, reread } from "./career.fixtures";

// Plan 53, C1 (#1800): a career copies the second divisions, the legends and
// the real free agents, apart from its clubs, and nothing it shows or plays
// reads them yet. Loads the whole real content: slow group.

const ids = (rows: readonly { readonly id: string }[]) =>
	rows.map(({ id }) => id);

const peopleOf = () => {
	const { people } = loadRealCareerContent();
	if (!people) throw new Error("no people");
	return people;
};

let game: ReturnType<typeof careerCore>;
beforeAll(() => {
	game = careerCore();
	game.send("career.create", { team: "T1", seed: 9 });
});

describe("the content of a real career", () => {
	it("has everybody outside the top leagues", () => {
		const { secondDivisions, ...others } = peopleOf();
		expect(ids(secondDivisions.players)).toEqual(ids(secondPlayers));
		expect(ids(secondDivisions.teams)).toEqual(ids(secondTeams));
		expect(ids(others.legends)).toEqual(ids(legends.players));
		expect(ids(others.freeAgents)).toEqual(ids(freeAgents.players));
	});

	it("does not have where they come from", () => {
		const people = JSON.stringify(peopleOf());
		expect(people).not.toContain("provenance");
		expect(people).not.toContain("cargoquery");
	});

	it("is another version than the content of quick draft, which lacks them", () => {
		const quick = loadRealContent();
		expect(loadRealCareerContent().version).not.toBe(quick.version);
		expect(quick).not.toHaveProperty("people");
		expect(loadRealExhibitionContent()).not.toHaveProperty("people");
	});

	it("only has academies of the clubs of its top leagues", () => {
		const { match } = loadRealCareerContent();
		const clubs = ids(match.teams);
		for (const { club } of peopleOf().secondDivisions.academies)
			expect(clubs).toContain(club);
	});
});

describe("a career with them", () => {
	it("keeps them when it is read back", () => {
		const { career } = reread(game.session().state);
		expect(career?.content.people).toEqual(peopleOf());
	});

	it("is not read with one of its players outside the top leagues too", () => {
		const { state } = game.session();
		const { career } = state;
		if (!career) throw new Error("no career");
		const [legend, ...rest] = peopleOf().legends;
		const [player] = career.content.content.players;
		if (!legend || !player) throw new Error("nobody");
		const people = {
			...peopleOf(),
			legends: [{ ...legend, id: player.id }, ...rest],
		};
		const content = { ...career.content, people };
		expect(() => reread({ ...state, career: { ...career, content } })).toThrow(
			"not one this build writes",
		);
	});

	it("shows none of their clubs or players", () => {
		const { secondDivisions, ...others } = peopleOf();
		const outside = new Set([
			...ids(secondDivisions.teams),
			...ids(secondDivisions.players),
			...ids(secondDivisions.staff),
			...ids(others.legends),
			...ids(others.freeAgents),
		]);
		const named = (view: unknown): string[] =>
			typeof view === "string"
				? [view]
				: view && typeof view === "object"
					? Object.values(view).flatMap(named)
					: [];
		for (const [kind, params] of [
			["career.teams", { content: "real" }],
			["career.offers", {}],
			["market.players", {}],
			["market.staff", {}],
			["market.director", {}],
			["team.profile", { team: "T1" }],
			["season.overview", {}],
		] as const)
			expect(
				named(game.query(kind, params)).filter((text) => outside.has(text)),
				kind,
			).toEqual([]);
	});

	it("has no sporting director who negotiates with them", () => {
		const { secondDivisions, ...others } = peopleOf();
		const { content } = game.session().state.career ?? {};
		const person = content?.match.staff?.find(({ team }) => team === "T1")?.id;
		const post = { role: "sportingDirector" };
		game.send("staff.assign", { team: "T1", person, post });
		expect(game.query("market.director", {})).toMatchObject({
			director: { person },
		});
		const delegate = (target: object) =>
			game.attempt("market.delegate", target);
		const player = content?.content.players.find(({ team }) => team !== "T1");
		// They do negotiate, today, with a player of another club.
		expect(delegate({ player: player?.id }).ok).toBe(true);
		const nobody = { code: "wrong-action", params: {} };
		for (const target of [
			{ player: secondDivisions.players[0]?.id },
			{ staff: secondDivisions.staff[0]?.id },
			{ player: others.legends[0]?.id },
			{ player: others.freeAgents[0]?.id },
		])
			expect(delegate(target)).toEqual({ ok: false, error: nobody });
	});
});

it("every champion they play is in the catalogue", () => {
	const { secondDivisions, legends, freeAgents } = peopleOf();
	const catalogue = new Set(
		loadRealCareerContent().content.champions.map(({ id }) => String(id)),
	);
	const played = [
		...secondDivisions.players,
		...legends,
		...freeAgents,
	].flatMap(({ mains, secondary, weak, mastery }) => [
		...mains,
		...secondary,
		...weak,
		...mastery.map(({ champion }) => champion),
	]);
	expect(played.filter((champion) => !catalogue.has(champion))).toEqual([]);
});

describe("the people of a career are not valid", () => {
	const people = () => structuredClone(peopleOf());

	it("with a person twice, even in two lists", () => {
		const twice = people();
		const [player] = twice.secondDivisions.players;
		const [legend] = twice.legends;
		if (!player || !legend) throw new Error("nobody");
		legend.id = player.id;
		expect(careerPeople.safeParse(twice).success).toBe(false);
	});

	it.each(["players", "staff"] as const)(
		"with %s of a club that is not in a second division",
		(list) => {
			const lost = people();
			const [person] = lost.secondDivisions[list];
			if (!person) throw new Error("nobody");
			person.team = "nobody";
			expect(careerPeople.safeParse(lost).success).toBe(false);
		},
	);

	it.each(["teams", "staff"] as const)("with %s that repeat an id", (list) => {
		const twice = people();
		const rows: { id: string }[] = twice.secondDivisions[list];
		rows.push(...structuredClone(rows.slice(0, 1)));
		expect(careerPeople.safeParse(twice).success).toBe(false);
	});

	it("with an academy that is not in a second division", () => {
		const lost = people();
		const links: { academy: string }[] = lost.secondDivisions.academies;
		const [link] = links;
		if (!link) throw new Error("no academy");
		link.academy = "nobody";
		expect(careerPeople.safeParse(lost).success).toBe(false);
	});
});

describe("the people outside the top leagues", () => {
	const top = loadRealCareerContent;
	const people = () => structuredClone(peopleOf());

	it("are apart from the clubs, players and staff of the top leagues", () => {
		expect(outsideTopLeagues(people(), top())).toBe(true);
	});

	const cases: readonly (readonly [
		string,
		(people: CareerPeople) => { id: string }[],
		"teams" | "players" | "staff",
	])[] = [
		["club", ({ secondDivisions }) => secondDivisions.teams, "teams"],
		["player", ({ secondDivisions }) => secondDivisions.players, "players"],
		["staff member", ({ secondDivisions }) => secondDivisions.staff, "staff"],
		["legend", ({ legends }) => legends, "players"],
		["free agent", ({ freeAgents }) => freeAgents, "players"],
	];
	it.each(cases)("are not if a %s is in them too", (_, listOf, topList) => {
		const both = people();
		const [person] = listOf(both);
		const { content, match } = top();
		const [known] =
			topList === "players" ? content.players : (match[topList] ?? []);
		if (!person || !known) throw new Error("nobody");
		person.id = known.id;
		expect(outsideTopLeagues(both, top())).toBe(false);
	});
});
