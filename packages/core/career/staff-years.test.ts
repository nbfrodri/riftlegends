import {
	careerFacts,
	checkSavedCareer,
	contentDatabase,
	decodeFact,
	encodeFact,
	type StaffMember,
} from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { fairStaffSalary } from "../market/staff-decision";
import { type Fact, reread } from "./career.fixtures";
import { careerOf, marketOf } from "./market.fixtures";
import { playYear } from "./market-years.fixtures";
import { careerContent, parseCareer, saveCareer } from "./saved-career";
import { staffedCareer, staffPerson } from "./staff.fixtures";
import { CLUBS, reopened, staffMarket } from "./staff-market.fixtures";
import { everyStaff, staffSituation, staffValue } from "./staff-people";
import { clubExperience, developStaff } from "./staff-years";

const head = { role: "headCoach" } as const;
const assistant = { role: "assistantCoach" } as const;
const analyst = { role: "analyst" } as const;
const cy = staffPerson("cy", "forge", analyst);
const staff: StaffMember[] = [
	{ ...staffPerson("ana", "forge", head), birthDate: "1998-01-16" },
	{ ...staffPerson("bo", "forge", assistant), estimated: ["role"] },
	{
		...cy,
		birthDate: "1997",
		attributes: { ...cy.attributes, preparation: 90, metaReading: 90 },
	},
	{
		...staffPerson("dee", "shoal", assistant),
		birthDate: "1990",
		estimated: ["birthDate"],
	},
	staffPerson("eli", "shoal", analyst),
	staffPerson("flo", "breakwater", head),
	staffPerson("gus", "sunspoke", head),
];

function atClose() {
	const { game, created } = staffedCareer(staff);
	const told = [...created, ...playYear(game)];
	told.push(
		...game.send("staff.assign", { team: "forge", post: head, person: "bo" }),
	);
	return { ...game, told };
}

const database = (game: ReturnType<typeof atClose>) =>
	contentDatabase.parse(game.query("content.database", {})).staff?.members;

const developed = (facts: Fact[]) =>
	facts.filter(({ type }) => type === "staff.developed");

it("P9: a promotion by either manager sticks, an empty post gives no role", () => {
	const game = atClose();
	const original = careerContent(game.session().state);
	game.send("career.nextSeason", {});
	const who = (id: string) => database(game)?.find((p) => p.id === id);
	expect(who("bo")?.knownRole).toEqual(head);
	expect(who("bo")?.estimated ?? []).not.toContain("role");
	expect(who("ana")?.knownRole).toEqual(head);
	expect(who("dee")?.knownRole).toEqual(head);
	expect(careerContent(game.session().state)).toBe(original);
});

it("P9: a position changes the role, an analyst slot does not", () => {
	const role = { role: "positionalCoach", position: "top" } as const;
	const { game } = staffedCareer([
		staffPerson("ana", "forge", head),
		staffPerson("bo", "forge", role),
		staffPerson("cy", "forge", analyst),
	]);
	const { career, season } = marketOf(game);
	const closed = { ...season, stages: new Map() };
	expect(developStaff(career, closed).facts).toEqual([]);
	const post = { ...role, position: "mid" };
	game.send("staff.assign", { team: "forge", person: "bo", post });
	const { facts } = developStaff(careerOf(game), closed);
	expect(facts).toEqual([
		{
			type: "staff.developed",
			staff: [{ person: "bo", knownRole: post, attributes: {} }],
		},
	]);
});

it("P9: the sporting director post gives no known role", () => {
	const { game } = staffedCareer([
		{ ...staffPerson("ana", "forge", head), estimated: ["role"] },
	]);
	const post = { role: "sportingDirector" };
	game.send("staff.assign", { team: "forge", person: "ana", post });
	const { career, season } = marketOf(game);
	const closed = { ...season, stages: new Map() };
	expect(developStaff(career, closed).facts).toEqual([]);
});

it("E4–E6: one fact, years and the closing club's results, even without an age", () => {
	const game = atClose();
	const final = [...marketOf(game).season.stages.values()].at(-1);
	const facts = developed(game.send("career.nextSeason", {}));
	expect(facts).toHaveLength(1);
	const fact = careerFacts.schema.parse(facts[0]);
	if (fact.type !== "staff.developed") throw new Error("no staff fact");
	expect(fact.staff.map((row) => row.person)).toEqual(staff.map((p) => p.id));
	const [ana, bo, cy, dee] = fact.staff;
	expect(ana?.age).toBe(28);
	expect(bo).not.toHaveProperty("age");
	expect(bo?.knownRole).toEqual(head);
	expect(cy).toMatchObject({ age: 30, attributes: { analysis: [52, 2, 0] } });
	expect(cy).not.toHaveProperty("estimated");
	expect(dee).toMatchObject({ age: 37, estimated: true, knownRole: head });
	for (const { team, rank } of final?.standings.rows ?? []) {
		const bonus = rank === 1 ? 3 : rank === 2 ? 2 : 1;
		for (const row of fact.staff) {
			if (staff.find((p) => p.id === row.person)?.team !== team) continue;
			const gain = row.age === undefined ? 0 : 2;
			for (const key of ["experience", "reputation"] as const)
				expect(row.attributes[key]).toEqual([50 + gain + bonus, gain, bonus]);
		}
	}
});

it("E4: without playoffs a changed role alone counts, no extra points", () => {
	const { career, season } = marketOf(atClose());
	const { facts } = developStaff(career, { ...season, stages: new Map() });
	const fact = careerFacts.schema.parse({ ...facts[0], position: 1 });
	if (fact.type !== "staff.developed") throw new Error("no staff fact");
	const row = (id: string) => fact.staff.find((entry) => entry.person === id);
	expect(row("ana")?.attributes.experience).toEqual([52, 2, 0]);
	expect(row("bo")).toEqual({ person: "bo", knownRole: head, attributes: {} });
	expect(row("eli")).toBeUndefined();
});

it("E5: 400 people fit in one fact without repeating anyone", () => {
	const people = Array.from({ length: 400 }, (_, i) => ({
		...staffPerson(`coach-${i}`, CLUBS[i % CLUBS.length] ?? "forge", analyst),
		birthDate: String(1970 + (i % 36)),
	}));
	const { game } = staffedCareer(people);
	const { career, season } = marketOf(game);
	const { facts } = developStaff(career, season);
	expect(facts).toHaveLength(1);
	const fact = careerFacts.schema.parse({ ...facts[0], position: 1 });
	if (fact.type !== "staff.developed") throw new Error("no staff fact");
	expect(fact.staff.map((row) => row.person)).toEqual(people.map((p) => p.id));
	expect(decodeFact(careerFacts, encodeFact(fact))).toEqual(fact);
});

it("E4: each international counts once and bonuses stop at four", () => {
	const game = atClose();
	const { season } = marketOf(game);
	const [league] = season.formats;
	if (!league) throw new Error("no league");
	const stages = new Map(season.stages);
	const events = ["msi", "worlds"].map((id) => {
		for (const [key, progress] of season.stages)
			stages.set(key.replace(league.id, id), progress);
		return { ...league, id, kind: "international" as const };
	});
	const points = clubExperience({ formats: [league, ...events], stages });
	expect(new Set(points.values())).toEqual(new Set([3, 4]));
});

it("M2, E5: a save before and after the close gives the same next years", () => {
	function years(reopen: boolean) {
		const game = atClose();
		const result = [];
		for (let i = 0; i < 2; i++) {
			if (reopen) game.restore({ ...game.session(), state: reopened(game) });
			const facts = game.send("career.nextSeason", {});
			game.told.push(...facts);
			if (reopen) game.restore({ ...game.session(), state: reopened(game) });
			result.push({ facts: developed(facts), people: database(game) });
			if (!i) game.told.push(...playYear(game));
		}
		return result;
	}
	const read = years(true);
	expect(read).toEqual(years(false));
	const after = read[1]?.people?.find((p) => p.id === "cy");
	expect(after?.attributes.analysis).toBe(54);
});

it("E5: free agents without dates stay out, including after a move and reload", () => {
	const game = staffMarket();
	game.told.push(...playYear(game));
	const facts = developed(game.send("career.nextSeason", {}));
	expect(facts).toHaveLength(1);
	const fact = careerFacts.schema.parse(facts[0]);
	if (fact.type !== "staff.developed") throw new Error("no staff fact");
	const ids = fact.staff.map(({ person }) => person);
	expect(ids).not.toContain("kit");
	expect(ids).not.toContain("lou");
	const read = reopened(game).career;
	expect(read?.season.season?.content.roster?.staff).toEqual(
		everyStaff(marketOf(game)),
	);
});

it("E5: a free agent with a date ages without points from the club he left", () => {
	const { career, season } = marketOf(staffMarket());
	const roster = season.content.roster;
	const members = everyStaff({ season }).map((member) =>
		member.id === "kit" ? { ...member, birthDate: "1990" } : member,
	);
	if (!roster) throw new Error("nobody has moved");
	const content = { ...season.content, roster: { ...roster, staff: members } };
	const { facts } = developStaff(career, { ...season, content });
	const fact = careerFacts.schema.parse({ ...facts[0], position: 1 });
	if (fact.type !== "staff.developed") throw new Error("no staff fact");
	const kit = fact.staff.find(({ person }) => person === "kit");
	expect(members.find(({ id }) => id === "kit")?.team).toBeNull();
	expect(kit?.age).toBe(37);
	expect(kit).not.toHaveProperty("knownRole");
	expect(kit?.attributes.experience?.[1]).toBeGreaterThan(0);
	expect(kit?.attributes.experience?.[2]).toBe(0);
});

it("M2: unknown people cannot acquire ratings in a save", () => {
	const { game } = staffedCareer(staff);
	const { state } = game.session();
	const saved = saveCareer(state);
	const check = (person: string) => {
		const data = JSON.parse(saved.state);
		data.staffDevelopment = [{ person, attributes: { analysis: 52 } }];
		return checkSavedCareer(
			parseCareer({
				...saved,
				content: careerContent(state),
				state: JSON.stringify(data),
			}),
		);
	};
	expect(check("ana")).toBeDefined();
	expect(check("missing")).toBeUndefined();
});

it("the market, pay and levels read the current ratings", () => {
	const game = atClose();
	const values = () => {
		const state = marketOf(game);
		const member = everyStaff(state).find((p) => p.id === "cy");
		if (!member) throw new Error("no analyst");
		const offer = { from: "forge", window: 0 };
		const situation = staffSituation(state, member, offer);
		return [
			staffValue(state, member),
			fairStaffSalary(situation, "analyst"),
			database(game)?.find((p) => p.id === "cy")?.levels.analyst ?? 0,
		];
	};
	const before = values();
	game.send("career.nextSeason", {});
	for (const [i, value] of values().entries())
		expect(value).toBeGreaterThan(before[i] ?? 0);
	const { state } = game.session();
	expect(saveCareer(reread(state)).state).toBe(saveCareer(state).state);
	expect(careerOf(game).content.match.staff).toEqual(staff);
});
