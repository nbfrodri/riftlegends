import type {
	Drake,
	MapSnapshot,
	MatchView,
	PitTimers,
} from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { PitTimer } from "../src/renderer/match/pit-timer";
import { drakesAhead, pitsAt } from "../src/renderer/match/pit-timers";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const start: PitTimers = {
	dragon: { objective: "dragon", at: 240, until: null },
	baron: { objective: "grub", at: 420, until: 840 },
};

describe("pit timer (#886)", () => {
	test("counts down to the next objective and tells its clock time", async () => {
		await renderInLocale(
			<PitTimer pit="dragon" timer={start.dragon} second={180} />,
			"es-ES",
		);
		const pit = screen.getByRole("region", { name: "Foso del dragón" });
		expect(pit.textContent).toContain("Dragón");
		expect(pit.textContent).toContain("en 01:00");
		expect(pit.getAttribute("data-tooltip-heading")).toBe("Foso del dragón");
		expect(pit.dataset.tooltip).toContain("Aparece a las 04:00.");
		expect(pit.dataset.tooltip).toContain("dragón anciano");
	});

	test("says the objective is up once its second has come", async () => {
		await renderInLocale(
			<PitTimer pit="dragon" timer={start.dragon} second={240} />,
			"es-ES",
		);
		const pit = screen.getByRole("region", { name: "Foso del dragón" });
		expect(pit.textContent).toContain("Vivo");
		expect(pit.textContent).not.toContain("01:00");
		expect(pit.dataset.tooltip).not.toContain("Aparece");
	});

	test("tells when untaken grubs or herald leave the pit", async () => {
		await renderInLocale(
			<PitTimer pit="baron" timer={start.baron} second={500} />,
		);
		const pit = screen.getByRole("region", { name: "Baron pit" });
		expect(pit.textContent).toContain("Void grubs");
		expect(pit.textContent).toContain("Up");
		expect(pit.dataset.tooltip).toContain("they leave at 14:00");
	});

	test("names the elder and the baron when they come next", async () => {
		await renderInLocale(
			<>
				<PitTimer
					pit="dragon"
					timer={{ objective: "elder", at: 2040, until: null }}
					second={1740}
				/>
				<PitTimer
					pit="baron"
					timer={{ objective: "baron", at: 1800, until: null }}
					second={1740}
				/>
			</>,
		);
		const dragon = screen.getByRole("region", { name: "Dragon pit" });
		expect(dragon.textContent).toContain("Elder dragon");
		expect(dragon.textContent).toContain("in 05:00");
		const baron = screen.getByRole("region", { name: "Baron pit" });
		expect(baron.textContent).toContain("Baron");
		expect(baron.textContent).toContain("in 01:00");
	});
});

// Plan 35, O16 (#913): the type of the next dragon and, from the third on, of
// the soul.
describe("the type in the dragon pit's timer (#913)", () => {
	const later = { objective: "dragon", at: 1080, until: null } as const;

	test.each([
		["es-ES", "Foso del dragón", "Dragón de montaña", "Aparece a las 18:00."],
		["en-US", "Dragon pit", "Mountain dragon", "Spawns at 18:00."],
	])(
		"in %s it names the next dragon and its exact second",
		async (locale, name, title, spawns) => {
			await renderInLocale(
				<PitTimer
					pit="dragon"
					timer={later}
					second={1000}
					drakes={{ next: "mountain" }}
				/>,
				locale,
			);
			const pit = screen.getByRole("region", { name });
			expect(pit.textContent).toContain(title);
			expect(pit.dataset.tooltip).toContain(spawns);
			expect(pit.dataset.tooltip).not.toMatch(/alma de montaña|mountain soul/);
		},
	);

	test.each([
		["es-ES", "Foso del dragón", "el alma de nube"],
		["en-US", "Dragon pit", "the cloud dragon soul"],
	])(
		"in %s, once the map is set, its tooltip says whose soul it gives",
		async (locale, name, soul) => {
			await renderInLocale(
				<PitTimer
					pit="dragon"
					timer={later}
					second={1000}
					drakes={{ next: "cloud", map: "cloud" }}
				/>,
				locale,
			);
			expect(screen.getByRole("region", { name }).dataset.tooltip).toContain(
				soul,
			);
		},
	);

	test("without a type, and for the elder, it reads as before", async () => {
		await renderInLocale(
			<>
				<PitTimer pit="dragon" timer={later} second={1000} drakes={{}} />
				<PitTimer
					pit="dragon"
					timer={{ objective: "elder", at: 2040, until: null }}
					second={1740}
					drakes={{ next: "cloud", map: "cloud" }}
				/>
			</>,
			"es-ES",
		);
		const [plain, elder] = screen.getAllByRole("region");
		expect(plain?.textContent).toBe("Dragónen 01:20");
		expect(elder?.textContent).toBe("Dragón ancianoen 05:00");
		expect(elder?.dataset.tooltip).not.toContain("nube");
	});
});

const side = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];
const snapshot = (minute: number, pits?: PitTimers): MapSnapshot => ({
	minute,
	blue: side,
	red: side,
	players: [],
	...(pits ? { pits } : {}),
});
const dragonAt = (minute: number, second: number, drake?: Drake) =>
	({
		type: "match.event",
		game: 1,
		position: 1,
		minute,
		second,
		kind: "dragon",
		side: "blue",
		zone: "dragon-pit",
		kills: [],
		gold: { blue: 0, red: 0 },
		chance: 5000,
		causes: [],
		...(drake && { drake }),
	}) as unknown as MatchView["facts"][number];
const respawned: PitTimers = {
	...start,
	dragon: { objective: "dragon", at: 540, until: null },
};

describe("pits at a second of the replay (#886)", () => {
	const match = (facts: MatchView["facts"]): MatchView => ({
		game: 1,
		facts,
		snapshots: [snapshot(4, start), snapshot(5, respawned)],
	});

	test("reads the minute's map until something in a pit falls", () => {
		expect(pitsAt(match([dragonAt(5, 30)]), 0, 269)).toEqual(start);
	});

	test("once a pit's objective falls, reads that pit from the next minute's map", () => {
		expect(pitsAt(match([dragonAt(5, 30)]), 0, 270)).toEqual(respawned);
	});

	test("games recorded before the timers have none", () => {
		expect(
			pitsAt({ game: 1, facts: [], snapshots: [snapshot(0)] }, 0, 0),
		).toBeUndefined();
	});
});

describe("the dragons ahead at a second of the replay (#913)", () => {
	const facts = [
		dragonAt(6, 10, "ocean"),
		dragonAt(12, 0, "hextech"),
		dragonAt(18, 0, "infernal"),
		dragonAt(23, 0, "infernal"),
	];

	test("the next one is the type of the next dragon taken", () => {
		expect(drakesAhead(facts, 0)).toEqual({ next: "ocean" });
		expect(drakesAhead(facts, 5 * 60 + 9)).toEqual({ next: "ocean" });
		expect(drakesAhead(facts, 5 * 60 + 10)).toEqual({ next: "hextech" });
	});

	test("after the second, the third sets the map, even if nobody takes more", () => {
		const map = { next: "infernal", map: "infernal" };
		expect(drakesAhead(facts, 11 * 60)).toEqual(map);
		expect(drakesAhead(facts, 40 * 60)).toEqual(map);
	});

	test("a dragon nobody takes has no type, nor has any in an old log", () => {
		expect(drakesAhead(facts.slice(0, 1), 10 * 60)).toEqual({});
		expect(drakesAhead(facts.slice(0, 2), 20 * 60)).toEqual({});
		expect(drakesAhead([dragonAt(6, 0), dragonAt(12, 0)], 0)).toEqual({});
	});
});
