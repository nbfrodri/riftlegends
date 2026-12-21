import type { AiContent, Role } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";

export type Champion = AiContent["champions"][number];
type Player = AiContent["players"][number];
type LaneMatchups = Map<Role, Map<string, number>>;
export type Roster = ReadonlyMap<Role, Player>;

function buildRosters(
	content: AiContent,
	champions: ReadonlyMap<string, Champion>,
) {
	const rosters = new Map<string, Map<Role, Player>>();
	for (const player of content.players) {
		const roster = rosters.get(player.team) ?? new Map<Role, Player>();
		// The first starter of each role plays; a sub only fills an empty role.
		const fielded = roster.get(player.role);
		if (fielded && (player.sub || !fielded.sub)) continue;
		const playable = (id: string) =>
			champions.get(id)?.positions.some((p) => p.role === player.role);
		roster.set(player.role, {
			...player,
			mains: player.mains.filter(playable),
			secondary: player.secondary.filter(playable),
		});
		rosters.set(player.team, roster);
	}
	return rosters;
}

function buildMatchups(content: AiContent) {
	const matchups = new Map<string, LaneMatchups>();
	for (const matchup of content.matchups) {
		const lanes =
			matchups.get(matchup.champion) ?? new Map<Role, Map<string, number>>();
		const opponents = lanes.get(matchup.role) ?? new Map<string, number>();
		opponents.set(matchup.against, matchup.value);
		lanes.set(matchup.role, opponents);
		matchups.set(matchup.champion, lanes);
	}
	return matchups;
}

function buildSynergies(
	content: AiContent,
	champions: ReadonlyMap<string, Champion>,
) {
	const synergies = new Map<string, Map<string, number>>();
	function link(a: string, b: string, value: number) {
		const partners = synergies.get(a) ?? new Map<string, number>();
		partners.set(b, value);
		synergies.set(a, partners);
	}
	for (const { a, b, value } of content.synergies) {
		link(a, b, value);
		link(b, a, value);
	}
	// Every champion a synergy names has a slot, so a row reads its partners by slot.
	const slots = new Map<string, number>();
	for (const id of [...champions.keys(), ...synergies.keys()])
		if (!slots.has(id)) slots.set(id, slots.size);
	const synergyRows = new Map<string, Int32Array>();
	for (const [id, partners] of synergies) {
		const row = new Int32Array(slots.size);
		for (const [partner, value] of partners)
			row[slots.get(partner) as number] = value * SCALE;
		synergyRows.set(id, row);
	}
	return { synergies, slots, synergyRows };
}

function buildIndex(content: AiContent) {
	const champions = new Map(content.champions.map((c) => [c.id, c]));
	const rosters = buildRosters(content, champions);
	const matchups = buildMatchups(content);
	const { synergies, slots, synergyRows } = buildSynergies(content, champions);
	return { champions, rosters, matchups, synergies, slots, synergyRows };
}

const indexes = new WeakMap<AiContent, ReturnType<typeof buildIndex>>();

/** Each loaded content snapshot has its own index, shared across draft turns. */
export function indexContent(content: AiContent) {
	const cached = indexes.get(content);
	if (cached) return cached;
	const index = buildIndex(content);
	indexes.set(content, index);
	return index;
}

export function selectedChampions(
	ids: readonly string[],
	champions: ReadonlyMap<string, Champion>,
) {
	return ids.flatMap((id) => champions.get(id) ?? []);
}
