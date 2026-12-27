import {
	DRAKES,
	type Drake,
	type MapSnapshot,
	type MatchView,
	type PitTimers,
} from "@rift-legends/contracts";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { DrakeIcon } from "../src/renderer/assets/drake-icon";
import { MapIcon } from "../src/renderer/assets/map-icon";
import { EventFeed } from "../src/renderer/match/event-feed";
import { RiftMap } from "../src/renderer/match/rift-map";
import { teamMap } from "../src/renderer/match/team-map";
import { TeamPanel } from "../src/renderer/match/team-panel";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Played = Extract<MatchView["facts"][number], { type: "match.event" }>;

// #2142: every dragon whose type is known shows that type's official icon.
const official = (drake: Drake) => `rift-asset://cdragon/drakes/${drake}.png`;
const generic = "rift-asset://cdragon/objectives/dragon.png";

const withCache = (ui: ReactElement) =>
	renderInLocale(
		<AssetsProvider api={fakeAssets({ state: "ready", version: "16.23" }).api}>
			{ui}
		</AssetsProvider>,
	);

const imageIn = (root: ParentNode, selector = "img") =>
	waitFor(() => {
		const found = root.querySelector(selector);
		if (!found) throw new Error("no image yet");
		return found;
	});

describe("the icon of a dragon type", () => {
	test.each(DRAKES)(
		"%s: official, and the own drawing if it fails",
		async (drake) => {
			const { container } = await withCache(<DrakeIcon drake={drake} />);
			const image = await imageIn(container);
			expect(image.getAttribute("src")).toBe(official(drake));
			expect(image.getAttribute("alt")).toBe("");
			fireEvent.error(image);
			expect(container.querySelector("img")).toBeNull();
			expect(container.querySelector(`svg[data-drake=${drake}]`)).toBeTruthy();
		},
	);

	test("without the cache, the own drawing", async () => {
		const { container } = await renderInLocale(<DrakeIcon drake="ocean" />);
		expect(container.querySelector("img")).toBeNull();
		expect(container.querySelector("svg[data-drake=ocean]")).toBeTruthy();
	});

	test("as an objective it falls back to the dragon without a type", async () => {
		const { container } = await withCache(
			<MapIcon kind="dragon" drake="cloud" />,
		);
		const image = await imageIn(container);
		expect(image.getAttribute("src")).toBe(official("cloud"));
		fireEvent.error(image);
		expect((await imageIn(container)).getAttribute("src")).toBe(generic);
	});

	test("an objective that is not a dragon ignores the type", async () => {
		const { container } = await withCache(
			<MapIcon kind="elder" drake="cloud" />,
		);
		expect((await imageIn(container)).getAttribute("src")).toBe(
			"rift-asset://cdragon/objectives/elder.png",
		);
	});
});

const side = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 4,
	soul: true,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];

describe("where a dragon shows", () => {
	const dragon = (minute: number, drake?: Drake): Played => ({
		type: "match.event",
		game: 1,
		minute,
		second: 0,
		kind: "dragon",
		side: "blue",
		zone: "dragon-pit",
		kills: [],
		gold: { blue: 0, red: 0 },
		chance: 5000,
		causes: [],
		...(drake && { drake }),
	});

	test("the log: each one's type, its soul's, and the generic one in older logs", async () => {
		const facts = [
			dragon(5),
			dragon(10, "infernal"),
			dragon(15, "ocean"),
			dragon(20, "hextech"),
			dragon(25, "hextech"),
		];
		const { container } = await withCache(
			<EventFeed
				facts={facts}
				second={1800}
				names={{ blue: "T1", red: "Gen.G" }}
				ids={{ blue: "t1", red: "geng" }}
				players={new Map()}
				ended
			/>,
		);
		await imageIn(container, "h3 img");
		expect(
			[...container.querySelectorAll("h3 img")].map((i) =>
				i.getAttribute("src"),
			),
		).toEqual([
			official("hextech"),
			official("hextech"),
			official("ocean"),
			official("infernal"),
			generic,
		]);
		const soul = screen.getByText("Hextech soul for T1").closest("p");
		expect(soul?.querySelector("img")?.getAttribute("src")).toBe(
			official("hextech"),
		);
	});

	const pits = (objective: "dragon" | "elder"): PitTimers => ({
		dragon: { objective, at: 240, until: null },
		baron: { objective: "baron", at: 1200, until: null },
	});
	const map = (objective: "dragon" | "elder", next?: Drake) => (
		<RiftMap
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "t1", red: "geng" }}
			views={{ blue: teamMap(side, 0), red: teamMap(side, 0) }}
			pits={pits(objective)}
			drakes={next ? { next } : {}}
			second={0}
		/>
	);

	test.each([
		["the next dragon's type", map("dragon", "mountain"), official("mountain")],
		["the generic one while unknown", map("dragon"), generic],
		[
			"the elder over any type",
			map("elder", "mountain"),
			"rift-asset://cdragon/objectives/elder.png",
		],
	])("the pit on the map: %s", async (_, ui, src) => {
		const { container } = await withCache(ui);
		const icon = await imageIn(container, "[data-pit=dragon] img");
		expect(icon.getAttribute("src")).toBe(src);
	});

	test.each([
		[
			"its type",
			{ ...side, soulType: "chemtech" as const },
			official("chemtech"),
		],
		["the generic one in older games", side, generic],
	])("the soul in the team's panel: %s", async (_, snapshot, src) => {
		await withCache(
			<TeamPanel side="blue" id="t1" name="T1" view={teamMap(snapshot, 60)} />,
		);
		const effects = screen.getByRole("list", { name: "Active effects" });
		expect((await imageIn(effects)).getAttribute("src")).toBe(src);
	});
});
