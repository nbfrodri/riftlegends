import type { MapSnapshot } from "@rift-legends/contracts";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AssetsProvider, useAssetSrc } from "../src/renderer/assets";
import type { PlayMark } from "../src/renderer/match/play-marks";
import { RiftMap } from "../src/renderer/match/rift-map";
import { teamMap } from "../src/renderer/match/team-map";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

// Plan 45, V22 (#1401): a kill, a dive or an invade shows the champion of the
// one who died inside its mark; without its portrait, the play's icon. A mark
// fades out over its last 10 seconds, unless motion is reduced.
const content = vi.hoisted(() => ({ set: "real" as "real" | "fictional" }));
vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	useDraftContent: () => content.set,
}));

afterEach(() => {
	cleanup();
	content.set = "real";
	delete document.documentElement.dataset.motion;
});

const intact = {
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

const players = new Map([
	["keria", { handle: "Keria", champion: "Rakan", championName: "Rakan" }],
]);
const kill: PlayMark = {
	kind: "kill",
	side: "blue",
	at: 840,
	until: 870,
	world: [1700, 13200],
	plates: 0,
	offset: [1.66, 1.66],
	victim: "keria",
};

function renderPlays(
	plays: PlayMark[],
	{ second = 840, assets = true }: { second?: number; assets?: boolean } = {},
) {
	const map = (
		<RiftMap
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "t1", red: "geng" }}
			views={{ blue: teamMap(intact, 0), red: teamMap(intact, 0) }}
			second={second}
			plays={plays}
			players={players}
		/>
	);
	if (!assets) return renderInLocale(map);
	const { api } = fakeAssets({ state: "ready", version: "16.23" });
	return renderInLocale(
		<AssetsProvider api={api}>
			{map}
			<AssetsReady />
		</AssetsProvider>,
	);
}

/** Shows once the assets are ready, so a test can wait for them to settle. */
function AssetsReady() {
	return useAssetSrc("cdragon", "probe") ? <output data-assets-ready /> : null;
}

/** Waits until the assets have loaded, when there are any to load. */
const assetsSettled = (assets: boolean) =>
	assets
		? waitFor(() => {
				if (!document.querySelector("[data-assets-ready]"))
					throw new Error("assets not ready yet");
			})
		: Promise.resolve();

const markOf = (name: RegExp) => screen.getByRole("img", { name });

test("a kill shows the portrait of the one who died, named as before", async () => {
	await renderPlays([kill]);
	const mark = markOf(/^Pick-off for T1, 14:00$/);
	await waitFor(() =>
		expect(
			mark.querySelector("img[data-play-portrait]")?.getAttribute("src"),
		).toBe("rift-asset://cdragon/champions/Rakan.png"),
	);
	expect(mark.querySelector("[data-play-icon]")).toBeNull();
});

test.each([
	["dive", /^Dive for T1/],
	["diveDenied", /^Dive denied for T1/],
	["invade", /^Invade for T1/],
] as const)("a %s shows the portrait too", async (kind, name) => {
	await renderPlays([{ ...kill, kind }]);
	await waitFor(() =>
		expect(markOf(name).querySelector("img[data-play-portrait]")).toBeTruthy(),
	);
});

test("a roam keeps its icon, even with a victim", async () => {
	await renderPlays([{ ...kill, kind: "roam" }]);
	await assetsSettled(true);
	const mark = markOf(/^Roam for T1/);
	expect(mark.querySelector("[data-play-icon=roam]")).toBeTruthy();
	expect(mark.querySelector("img")).toBeNull();
});

test.each([
	["fictional content", { content: "fictional" as const }],
	["no cached assets", { assets: false }],
	["an unknown victim", { victim: "nobody" }],
	["no victim (older logs)", { victim: undefined }],
])("with %s a kill keeps its icon", async (_, setup) => {
	if ("content" in setup) content.set = setup.content;
	const mark: PlayMark = { ...kill };
	if ("victim" in setup) mark.victim = setup.victim;
	const assets = !("assets" in setup);
	await renderPlays([mark], { assets });
	await assetsSettled(assets);
	const shown = markOf(/^Pick-off for T1/);
	expect(shown.querySelector("[data-play-icon=kill]")).toBeTruthy();
	expect(shown.querySelector("img")).toBeNull();
});

test("a portrait that fails to load gives way to the icon", async () => {
	await renderPlays([kill]);
	const mark = markOf(/^Pick-off for T1/);
	const portrait = await waitFor(() => {
		const img = mark.querySelector("img[data-play-portrait]");
		if (!img) throw new Error("no portrait yet");
		return img;
	});
	fireEvent.error(portrait);
	expect(mark.querySelector("[data-play-icon=kill]")).toBeTruthy();
});

const opacity = () =>
	(
		screen
			.getByRole("img", { name: /^Pick-off/ })
			.closest("[data-play]") as HTMLElement
	).style.opacity;

test("a mark is whole for 20 seconds and then fades", async () => {
	const { unmount } = await renderPlays([kill], { second: 860 });
	expect(opacity()).toBe("1");
	unmount();
	await renderPlays([kill], { second: 865 });
	expect(opacity()).toBe("0.5");
});

test("a mark that lives longer, as at ×16, stays whole until its own last 10 seconds", async () => {
	await renderPlays([{ ...kill, until: 936 }], { second: 900 });
	expect(opacity()).toBe("1");
});

test("with reduced motion a mark does not fade", async () => {
	document.documentElement.dataset.motion = "reduce";
	await renderPlays([kill], { second: 865 });
	expect(opacity()).toBe("");
});
