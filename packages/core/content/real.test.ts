import {
	aiContent,
	matchContent,
	PLAYER_PERSONALITIES,
	ROLES,
} from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { CONTENT_VERSION } from "../version";
import { indexContent } from "./content-index";
import { loadRealContent } from "./real";
import counters from "./real/champions/counters.json";

const LEAGUES = ["LCK", "LPL", "LEC", "LCP", "LCS", "CBLOL"];

// Parsing the whole snapshot takes seconds on a busy machine: it happens once,
// when the file loads, and the tests only compare (#1304).
const real = loadRealContent();
const reparsed = {
	draft: aiContent.parse(real.draft),
	match: matchContent.parse(real.match),
};

it("R: parses the real snapshot as draft and match content", () => {
	expect(reparsed.draft).toEqual(real.draft);
	expect(reparsed.match).toEqual(real.match);
});

it("A2: has teams from each of the six leagues", () => {
	const { match } = loadRealContent();
	expect(new Set(match.teams.map(({ league }) => league))).toEqual(
		new Set(LEAGUES),
	);
});

it("fields a player in every role of every team, starters before subs", () => {
	const { draft, match } = loadRealContent();
	const { rosters } = indexContent(draft);
	for (const team of match.teams) {
		const roster = rosters.get(team.id);
		for (const role of ROLES) {
			const player = roster?.get(role);
			expect(player, `${team.id} ${role}`).toBeDefined();
			const starter = draft.players.some(
				(p) => p.team === team.id && p.role === role && !p.sub,
			);
			if (starter) expect(player?.sub ?? false).toBe(false);
		}
	}
});

it("plays each club's chemistry and leader with the five it fields (#2143)", () => {
	const { draft, match } = loadRealContent();
	const { rosters } = indexContent(draft);
	const leaders = new Set(
		match.players.filter(({ leader }) => leader).map(({ id }) => id),
	);
	const wrong = match.teams.flatMap(({ id, chemistry }) => {
		const five = [...(rosters.get(id)?.values() ?? [])];
		const slotOf = (person: string) =>
			five.find((player) => player.id === person)?.role;
		const pairs = chemistry.map(({ a, b }) => `${slotOf(a)}-${slotOf(b)}`);
		const calling = five.filter((player) => leaders.has(player.id)).length;
		return pairs.join() === "top-jungle,mid-jungle,bot-support" && calling === 1
			? []
			: [`${id}: ${pairs}, ${calling} leaders`];
	});
	expect(wrong).toEqual([]);
});

it("marks one starter in each position of each club, listed first (#2143)", () => {
	const { players } = loadRealContent().draft;
	const seen = new Set<string>();
	const wrong = players.filter(({ team, role, sub }) => {
		const position = `${team}/${role}`;
		const first = !seen.has(position);
		seen.add(position);
		return first === sub;
	});
	expect(wrong.map(({ id }) => id)).toEqual([]);
});

it("R4: stores no champion names: each name repeats its id", () => {
	for (const champion of loadRealContent().draft.champions) {
		expect(champion.name).toBe(champion.id);
	}
});

it("keeps the shared rules and team plans of the fictional content", async () => {
	const { packagedDraftContent, packagedMatchContent } = await import(
		"./index"
	);
	const { draft, match } = loadRealContent();
	expect(draft.identities).toEqual(packagedDraftContent.identities);
	expect(match.rules).toEqual(packagedMatchContent.rules);
});

it("has its own content version, computed once", () => {
	expect(real.version).toBeGreaterThan(0);
	expect(real.version).not.toBe(CONTENT_VERSION);
	expect(loadRealContent()).toBe(real);
});
it("loads the generated team counters and their explanations", () => {
	expect(counters.length).toBeGreaterThan(0);
	expect(loadRealContent().draft.counters).toEqual(counters);
});

it("plan 17 C2: gives every real player a known personality", () => {
	const names = new Set(Object.keys(PLAYER_PERSONALITIES));
	expect(
		real.draft.players.every((player) => names.has(player.personality)),
	).toBe(true);
});

it("plan 17 C3: marks every real personality as an estimate", () => {
	const { players } = real.draft;
	const names = new Set(players.map((player) => player.personality));
	expect(names.size).toBe(Object.keys(PLAYER_PERSONALITIES).length);
	for (const { id, estimated } of players)
		expect(estimated, id).toContain("personality");
});

it("plan 50 D4: brings the secondary positions of the real players", () => {
	const { players } = real.draft;
	expect(players.some(({ roles }) => roles)).toBe(true);
	expect(players.some(({ roles }) => !roles)).toBe(true);
});

it("plan 40 C3: gives every real player a nature", () => {
	const { players } = loadRealContent().draft;
	expect(
		players.filter((player) => !player.nature).map((player) => player.id),
	).toEqual([]);
});

it("says of each champion whether it is melee, from Riot's attack range (#1548)", () => {
	const melee = (id: string) =>
		real.match.champions.find((champion) => champion.id === id)?.melee;
	expect(["Leona", "Nautilus", "Alistar", "Yasuo"].map(melee)).toEqual([
		true,
		true,
		true,
		true,
	]);
	expect(["Lulu", "Thresh", "Rakan", "Jinx"].map(melee)).toEqual([
		false,
		false,
		false,
		false,
	]);
});

it("plan 29 D2: brings the real staff, with known roles and no more than one head coach a team", () => {
	const staff = real.match.staff ?? [];
	const teams = new Set(real.match.teams.map(({ id }) => id));
	expect(new Set(staff.map(({ team }) => team))).toEqual(teams);
	for (const id of teams) {
		const heads = staff.filter(
			(member) => member.team === id && member.knownRole.role === "headCoach",
		);
		expect(heads.length, id).toBeLessThanOrEqual(1);
	}
	expect(
		staff.filter(({ estimated }) => !estimated?.includes("role")).length,
	).toBeGreaterThan(0);
});
