import { expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { indexContent } from "./content-index";

const [first] = fictionalContent.players;
if (!first) throw new Error("fixture without players");

const withRoster = (players: typeof fictionalContent.players) => ({
	...fictionalContent,
	players,
});

it.each([
	["before", true],
	["after", false],
])("fields the starter of a role when a sub is listed %s it", (_, subFirst) => {
	const sub = { ...first, id: "sub", handle: "Bench Warmer", sub: true };
	const starter = { ...first, sub: false };
	const roster = indexContent(
		withRoster(subFirst ? [sub, starter] : [starter, sub]),
	).rosters.get(first.team);
	expect(roster?.get(first.role)?.id).toBe(first.id);
});

it("fields the first listed player of a role that only has subs", () => {
	const a = { ...first, id: "a", handle: "SubA", sub: true };
	const b = { ...first, id: "b", handle: "SubB", sub: true };
	const roster = indexContent(withRoster([a, b])).rosters.get(first.team);
	expect(roster?.get(first.role)?.id).toBe("a");
});

it("keeps the first starter and appends unlisted synergy partners in encounter order", () => {
	const starter = { ...first, sub: false };
	const index = indexContent({
		...withRoster([starter, { ...starter, id: "later" }]),
		champions: [],
		synergies: [
			{ a: "z", b: "a", value: 2 },
			{ a: "b", b: "z", value: 3 },
		],
	});
	expect(index.rosters.get(first.team)?.get(first.role)?.id).toBe(first.id);
	expect([...index.slots.keys()]).toEqual(["z", "a", "b"]);
	expect(index.synergyRows.get("z")).toEqual(new Int32Array([0, 20000, 30000]));
});
