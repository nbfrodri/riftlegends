import { readFileSync } from "node:fs";
import { aiContent, matchContent } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { kitTraits } from "./champion-kit-rules.ts";
import { rankTiers, roles } from "./champion-presence.ts";
import { curatedTraitIds, estimatedTraits } from "./champion-traits.ts";

const parse = (file: string) =>
	JSON.parse(
		readFileSync(
			new URL(
				`../../packages/core/content/real/champions/${file}.json`,
				import.meta.url,
			),
			"utf8",
		),
	);
// The files weigh megabytes: each is read and parsed once, when this file
// loads, so a busy machine cannot push a test past its limit (#1304).
const files = new Map(
	[
		"champions",
		"matchups",
		"counters",
		"synergies",
		"provenance",
		"kits",
		"traits",
	].map((file) => [file, parse(file)]),
);
const read = (file: string) => {
	if (!files.has(file)) throw new Error(`${file}.json is not loaded`);
	return files.get(file);
};

it("the committed real champion files satisfy the core content contracts", () => {
	const champions = read("champions");
	const matchups = read("matchups");
	const synergies = read("synergies");
	expect(
		aiContent.safeParse({
			champions: champions.map(
				({
					cc: _cc,
					mobility: _mobility,
					frontline: _frontline,
					melee: _melee,
					...rest
				}: Record<string, unknown>) => rest,
			),
			matchups,
			counters: read("counters"),
			synergies,
			players: [],
			identities: [],
		}).error,
	).toBeUndefined();
	expect(
		matchContent.shape.champions.safeParse(
			champions.map(
				({ id, cc, mobility, frontline, melee }: Record<string, unknown>) => ({
					id,
					cc,
					mobility,
					frontline,
					melee,
				}),
			),
		).error,
	).toBeUndefined();
	expect(read("provenance").catalog.champions).toBe(champions.length);
});

it("R1/R3 give the entire playable catalog curated traits and meaningful relationships", () => {
	const champions = read("champions") as {
		id: string;
		positions: { role: string; tier: string }[];
	}[];
	const matchups = read("matchups") as {
		champion: string;
		against: string;
		role: string;
		value: number;
	}[];
	const counters = read("counters") as {
		champion: string;
		against: string;
		value: number;
	}[];
	const synergies = read("synergies") as {
		a: string;
		b: string;
		value: number;
	}[];
	expect([...curatedTraitIds].sort()).toEqual(
		champions.map(({ id }) => id).sort(),
	);
	const { estimated, classFallbacks } = read("provenance");
	expect(classFallbacks).toEqual([]);
	// Each champion's rows, gathered in one pass instead of one per champion.
	const relationshipsOf = new Map<string, typeof counters>();
	for (const row of [...matchups, ...counters]) {
		const rows = relationshipsOf.get(row.champion) ?? [];
		rows.push(row);
		relationshipsOf.set(row.champion, rows);
	}
	const synergiesOf = new Map<string, number>();
	for (const { a, b } of synergies)
		for (const id of new Set([a, b]))
			synergiesOf.set(id, (synergiesOf.get(id) ?? 0) + 1);
	for (const { id, positions } of champions) {
		const traits = estimatedTraits(id, []);
		expect(
			traits.split.reduce((sum, damage) => sum + damage, 0),
			id,
		).toBe(100);
		if (traits.estimate) expect(estimated, id).toContain(id);
		expect(positions.length, id).toBeGreaterThan(0);
		expect(
			positions.every(({ tier }) =>
				["S+", "S", "A", "B", "C", "D"].includes(tier),
			),
			id,
		).toBe(true);
		const relationships = relationshipsOf.get(id) ?? [];
		for (const direction of [-1, 1]) {
			const opponents = new Set(
				relationships
					.filter(({ value }) => value * direction > 0)
					.map(({ against }) => against),
			);
			expect(
				opponents.size,
				`${id} counter direction ${direction}`,
			).toBeGreaterThanOrEqual(3);
		}
		expect(synergiesOf.get(id) ?? 0, id).toBeGreaterThanOrEqual(3);
	}
	const lane = new Map(
		matchups.map((m) => [
			JSON.stringify([m.champion, m.against, m.role]),
			m.value,
		]),
	);
	// One assertion for all the rows: one each was most of this test (#1967).
	expect(
		matchups.filter(
			({ champion, against, role, value }) =>
				lane.get(JSON.stringify([against, champion, role])) !== -value,
		),
	).toEqual([]);
	const team = new Map(
		counters.map((m) => [JSON.stringify([m.champion, m.against]), m.value]),
	);
	expect(
		counters.filter(
			({ champion, against, value }) =>
				team.get(JSON.stringify([against, champion])) !== -value,
		),
	).toEqual([]);
	expect(synergies.every(({ a, b, value }) => a < b && value > 0)).toBe(true);
});

it("#340 takes control, damage and the ultimate cooldown from the game data", () => {
	const champions = read("champions") as { id: string }[];
	const kits = read("kits") as {
		id: string;
		attackRange: number;
		ultCooldown: number[] | null;
		slots: Record<string, { damage: string[] }>;
	}[];
	const traits = read("traits") as {
		id: string;
		sources: Record<string, string>;
	}[];
	const { kits: kitSource, traitsToReview } = read("provenance");
	expect(kitSource.missing).toEqual([]);
	expect(kits.map(({ id }) => id)).toEqual(champions.map(({ id }) => id));
	expect(traits.map(({ id }) => id)).toEqual(champions.map(({ id }) => id));
	for (const { id, attackRange, ultCooldown, slots } of kits) {
		expect(attackRange, id).toBeGreaterThan(0);
		// Zero or scripted cooldowns are listed, never invented.
		expect(kitSource.noUltimateCooldown.includes(id), id).toBe(!ultCooldown);
		if (ultCooldown) {
			expect(ultCooldown, id).toHaveLength(3);
			expect(
				ultCooldown.every((seconds) => seconds > 0),
				id,
			).toBe(true);
		}
		const damage = Object.values(slots).some((slot) => slot.damage.length);
		expect(traitsToReview.includes(id), id).toBe(!damage);
	}
	// No ultimate waits under 10 s unless its short cooldown is by design: it
	// swaps forms, stacks or recasts (#622). Charged ultimates take the recharge
	// of one charge (rule chargeRecharge), so Teemo waits 25 s or more.
	const shortByDesign = new Set([
		"Anivia",
		"Belveth",
		"Elise",
		"Jayce",
		"Kassadin",
		"KogMaw",
		"Nidalee",
		"Quinn",
		"Samira",
		"Zoe",
	]);
	const rows = read("champions") as {
		id: string;
		ultCooldownTenths: number[];
	}[];
	const tooShort = rows.filter(
		({ id, ultCooldownTenths }) =>
			Math.min(...ultCooldownTenths) < 100 && !shortByDesign.has(id),
	);
	expect(tooShort.map(({ id }) => id)).toEqual([]);
	expect(
		rows
			.find(({ id }) => id === "Teemo")
			?.ultCooldownTenths.every((t) => t >= 200),
	).toBe(true);
	const published = read("champions") as {
		id: string;
		traitSources: Record<string, string>;
	}[];
	expect(
		published.find(({ id }) => id === "Teemo")?.traitSources.ultCooldownTenths,
	).toBe("rule");
	// Few champions lack the data; the list is the review queue.
	expect(kitSource.noUltimateCooldown.length).toBeLessThanOrEqual(5);
	expect(traitsToReview.length).toBeLessThanOrEqual(5);
	for (const { id, sources } of traits)
		expect(sources.range, id).toBe("source");
});

it("#340 never replaces a trait from the game data with an estimate", () => {
	const champions = read("champions") as { id: string }[];
	const kits = new Map(
		(read("kits") as { id: string }[]).map((kit) => [kit.id, kit]),
	);
	for (const { id } of champions) {
		const derived = kitTraits(id, [], kits.get(id) as never);
		for (const trait of derived.estimatedKit)
			expect(estimatedTraits(id, []).kit, id).toContain(trait);
		// What the data decides is absent from the estimated list.
		for (const trait of ["wombo", "hook", "projectileBlock", "knockupUlt"])
			expect(derived.estimatedKit, `${id} ${trait}`).not.toContain(trait);
	}
});

it("M1: in every role, sorting the published power by quota gives the published tier (#992)", () => {
	const champions = read("champions") as {
		id: string;
		positions: { role: string; tier: string; power: number }[];
	}[];
	for (const role of roles) {
		const rows = champions.flatMap(({ id, positions }) =>
			positions
				.filter((position) => position.role === role)
				.map(({ tier, power }) => ({ id, tier, power })),
		);
		expect(rows.length).toBeGreaterThan(0);
		const byPower = rankTiers(
			rows.map(({ id, power }) => ({ id, score: power, samples: 1000 })),
		);
		expect(Object.fromEntries(byPower)).toEqual(
			Object.fromEntries(rows.map(({ id, tier }) => [id, tier])),
		);
	}
});

it("publishes the hybrids as mixed, with a manual source (#1047)", () => {
	const published = read("champions") as {
		id: string;
		damage: string;
		split: number[];
		traitSources: Record<string, string>;
	}[];
	const byId = new Map(published.map((champion) => [champion.id, champion]));
	for (const id of ["Kaisa", "Varus", "Corki", "Kayle", "Katarina", "KogMaw"]) {
		expect(byId.get(id)?.damage, id).toBe("mixed");
		expect(byId.get(id)?.traitSources.damage, id).toBe("manual");
	}
	expect(byId.get("Kaisa")?.split).toEqual([60, 40, 0]);
	expect(byId.get("Yasuo")?.traitSources.damage).toBeUndefined();
});

// Damage type of the champions whose kit the rule marked as mixed (#1148).
// The source of each is the "Adaptive type" in the infobox of its League of
// Legends Wiki page (community data, CC BY-SA); the rule fixes the ones whose
// true damage was left out, and manualDamage the rest.
it("publishes the damage type the wiki gives for the champions the rule marked as mixed (#1148)", () => {
	const published = read("champions") as {
		id: string;
		damage: string;
		traitSources: Record<string, string>;
	}[];
	const byId = new Map(published.map((champion) => [champion.id, champion]));
	const physical = ["Fiora", "Gangplank", "Belveth"];
	const magic = [
		"Syndra",
		"Chogath",
		"Locke",
		"Fizz",
		"Sylas",
		"Teemo",
		"Viktor",
		"Kassadin",
		"Nidalee",
		"Evelynn",
		"Gwen",
	];
	for (const id of physical) expect(byId.get(id)?.damage, id).toBe("physical");
	for (const id of magic) expect(byId.get(id)?.damage, id).toBe("magic");
	for (const id of ["Fizz", "Teemo", "Gwen"]) {
		expect(byId.get(id)?.traitSources.damage, id).toBe("manual");
	}
	expect(byId.get("Fiora")?.traitSources.damage).toBeUndefined();
	expect(byId.get("Kaisa")?.damage).toBe("mixed");
});

it("publishes a damage type that agrees with the split, true damage counting for the larger type (#1148)", () => {
	const published = read("champions") as {
		id: string;
		damage: string;
		split: [number, number, number];
	}[];
	for (const { id, damage, split } of published) {
		if (damage === "utility") continue;
		const [physical, magic, trueDamage] = split;
		const side = physical >= magic ? trueDamage : 0;
		const expected =
			physical + side >= 70
				? "physical"
				: magic + trueDamage - side >= 70
					? "magic"
					: "mixed";
		expect(damage, `${id} ${split.join("/")}`).toBe(expected);
	}
});
