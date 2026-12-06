import type { MapSnapshot, PitTimers } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { mapPoint, PITS, STRUCTURES } from "../src/renderer/match/rift-layout";
import { RiftMap } from "../src/renderer/match/rift-map";
import { type TeamMap, teamMap } from "../src/renderer/match/team-map";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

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
const names = { blue: "Forge", red: "Shoal" };
const pits: PitTimers = {
	dragon: { objective: "dragon", at: 300, until: null },
	baron: { objective: "grub", at: 420, until: 840 },
};

/** Where a mark sits on the map, as its percentage offsets. */
const placed = (element: HTMLElement) => {
	const at = element.closest<HTMLElement>("[data-at]");
	return at && { left: at.style.left, top: at.style.top };
};
const percent = (world: readonly [number, number]) => {
	const { left, top } = mapPoint(world);
	return { left: `${left}%`, top: `${top}%` };
};

function renderMap(
	views: { blue: TeamMap; red: TeamMap },
	extra: { pits?: PitTimers; second?: number } = {},
) {
	return renderInLocale(
		<RiftMap
			names={names}
			views={views}
			pits={extra.pits}
			second={extra.second ?? 0}
		/>,
		"es-ES",
	);
}

test("each team's structures stand at their real map position, lane by lane", async () => {
	await renderMap({ blue: teamMap(intact, 0), red: teamMap(intact, 0) });
	for (const [team, side] of [
		["Forge", "blue"],
		["Shoal", "red"],
	] as const) {
		const base = within(
			screen.getByRole("group", { name: `Estructuras de ${team}` }),
		);
		expect(base.getAllByLabelText("Torre en pie")).toHaveLength(11);
		expect(base.getAllByLabelText("Inhibidor en pie")).toHaveLength(3);
		for (const lane of ["top", "mid", "bot"] as const) {
			const group = within(
				base.getByRole("group", {
					name: { top: "Top", mid: "Mid", bot: "Bot" }[lane],
				}),
			);
			const towers = group.getAllByLabelText("Torre en pie");
			expect(towers.map(placed)).toEqual(
				STRUCTURES[side].lanes[lane].towers.map(percent),
			);
			expect(placed(group.getByLabelText("Inhibidor en pie"))).toEqual(
				percent(STRUCTURES[side].lanes[lane].inhibitor),
			);
		}
		const nexus = within(base.getByRole("group", { name: "Nexo" }));
		expect(nexus.getAllByLabelText("Torre en pie").map(placed)).toEqual(
			STRUCTURES[side].nexusTowers.map(percent),
		);
		expect(placed(nexus.getByLabelText("Nexo en pie"))).toEqual(
			percent(STRUCTURES[side].nexus),
		);
	}
});

test("standing structures take their side's colour; destroyed ones are grey and struck", async () => {
	await renderMap({
		blue: teamMap(intact, 60),
		red: teamMap(
			{
				...intact,
				towers: { top: 2, mid: 0, bot: 0 },
				inhibitors: { top: 180, mid: null, bot: null },
			},
			60,
		),
	});
	const shoal = screen.getByRole("group", { name: "Estructuras de Shoal" });
	const top = within(within(shoal).getByRole("group", { name: "Top" }));
	const down = top.getAllByLabelText("Torre destruida");
	expect(down).toHaveLength(2);
	for (const icon of [...down, top.getByLabelText("Inhibidor destruido")]) {
		expect(icon.dataset.down).toBe("true");
		expect(icon.className).toContain("after:-rotate-45");
	}
	const standing = top.getByLabelText("Torre en pie");
	expect(standing.dataset.down).toBe("false");
	expect(standing.closest("[data-side]")?.getAttribute("data-side")).toBe(
		"red",
	);
	// The inhibitor says when it is back, next to it.
	expect(top.getByText("02:00")).toBeTruthy();
	expect(top.getByText("vuelve en")).toBeTruthy();
});

test("a fallen nexus tower counts down to its respawn and the time goes once it is back (#883)", async () => {
	const nexusOf = (red: MapSnapshot["red"], second: number) => {
		cleanup();
		return renderMap({
			blue: teamMap(intact, second),
			red: teamMap(red, second),
		}).then(() =>
			within(
				within(
					screen.getByRole("group", { name: "Estructuras de Shoal" }),
				).getByRole("group", { name: "Nexo" }),
			),
		);
	};
	const down = { ...intact, nexusTowers: 1, nexusRespawns: [20 * 60 + 35] };
	const nexus = await nexusOf(down, 19 * 60);
	expect(nexus.getByLabelText("Torre destruida")).toBeTruthy();
	expect(nexus.getByText("01:35")).toBeTruthy();
	expect(nexus.getByText("vuelve en")).toBeTruthy();
	expect((await nexusOf(down, 20 * 60)).getByText("00:35")).toBeTruthy();
	const back = await nexusOf(intact, 21 * 60);
	expect(back.getAllByLabelText("Torre en pie")).toHaveLength(2);
	expect(back.queryByText("vuelve en")).toBeNull();
});

test("each pit shows when its next objective spawns, beside it", async () => {
	await renderMap(
		{ blue: teamMap(intact, 0), red: teamMap(intact, 0) },
		{ pits, second: 240 },
	);
	const dragon = screen.getByRole("region", { name: "Foso del dragón" });
	expect(dragon.textContent).toContain("en 01:00");
	expect(dragon.closest("[data-pit]")?.getAttribute("data-pit")).toBe("dragon");
	expect(placed(dragon)).toEqual(percent(PITS.dragon));
	const baron = screen.getByRole("region", { name: "Foso del barón" });
	expect(baron.textContent).toContain("Larvas");
	expect(placed(baron)).toEqual(percent(PITS.baron));
});

/**
 * The only mark in a pit's flow: what is centred on the pit's world position.
 * Everything else (timer and effects) is taken out of the flow beside it.
 */
const inFlow = (pit: string) => {
	const anchor = document.querySelector(`[data-pit=${pit}] > *`);
	return [...(anchor?.children ?? [])].filter(
		(child) => !child.className.toString().split(" ").includes("absolute"),
	);
};

test.each([
	["baron", "grub", "left-[calc(100%"],
	// Below the dragon pit: to its left stands blue's mid inner tower (#876).
	["dragon", "dragon", "top-[calc(100%"],
] as const)(
	"the %s pit's objective icon sits exactly on the pit, with the timer beside it",
	async (pit, objective, side) => {
		const { container } = await renderMap(
			{ blue: teamMap(intact, 0), red: teamMap(intact, 0) },
			{ pits, second: 240 },
		);
		const centred = inFlow(pit);
		expect(centred).toHaveLength(1);
		expect(centred[0]?.getAttribute("data-pit-icon")).toBe(objective);
		const wrapper = container.querySelector<HTMLElement>(`[data-pit=${pit}]`);
		expect(wrapper?.style.left).toBe(percent(PITS[pit]).left);
		expect(wrapper?.style.top).toBe(percent(PITS[pit]).top);
		// The timer names the objective; its icon is the one on the pit.
		const timer = screen.getByRole("region", {
			name: pit === "baron" ? "Foso del barón" : "Foso del dragón",
		});
		const holder = timer.closest(".absolute") as HTMLElement;
		expect(holder.className).toContain(side);
		expect(timer.querySelector("img, svg")).toBeNull();
	},
);

test("without timers each pit still shows one icon on its centre", async () => {
	await renderMap({ blue: teamMap(intact, 0), red: teamMap(intact, 0) });
	expect(inFlow("baron").map((el) => el.getAttribute("data-pit-icon"))).toEqual(
		["baron"],
	);
	expect(
		inFlow("dragon").map((el) => el.getAttribute("data-pit-icon")),
	).toEqual(["dragon"]);
});

test("active effects sit by the pit they come from, in their team's colour", async () => {
	await renderMap({
		blue: teamMap(
			{ ...intact, soul: true, buffs: { ...intact.buffs, baron: 3 } },
			60,
		),
		red: teamMap({ ...intact, buffs: { ...intact.buffs, elder: 2 } }, 60),
	});
	const at = (pit: string) =>
		screen
			.getAllByRole("list", { name: "Efectos activos" })
			.find(
				(list) => list.closest("[data-pit]")?.getAttribute("data-pit") === pit,
			);
	const baron = at("baron");
	const dragon = at("dragon");
	if (!baron || !dragon) throw new Error("Each pit lists its effects");
	const item = within(baron).getByLabelText("Buff de Barón");
	expect(item.textContent).toBe("Buff 02:00");
	expect(item.closest("[data-side]")?.getAttribute("data-side")).toBe("blue");
	const items = within(dragon).getAllByRole("listitem");
	expect(items.map((li) => li.getAttribute("aria-label"))).toEqual([
		"Buff de Dragón anciano",
		null,
	]);
	expect(items.map((li) => li.textContent)).toEqual([
		"Buff 01:00",
		"Alma de dragón",
	]);
	expect(
		items.map((li) => li.closest("[data-side]")?.getAttribute("data-side")),
	).toEqual(["red", "blue"]);
});

test("draws the cached minimap, or its own ground without it", async () => {
	const views = { blue: teamMap(intact, 0), red: teamMap(intact, 0) };
	const { container, unmount } = await renderMap(views);
	expect(container.querySelector("[data-ground]")).toBeTruthy();
	expect(container.querySelector("img[data-minimap]")).toBeNull();
	unmount();
	const { api } = fakeAssets({ state: "ready", version: "16.23" });
	const ready = await renderInLocale(
		<AssetsProvider api={api}>
			<RiftMap names={names} views={views} second={0} />
		</AssetsProvider>,
	);
	await waitFor(() =>
		expect(
			ready.container.querySelector("img[data-minimap]")?.getAttribute("src"),
		).toBe("rift-asset://cdragon/map/summoners-rift.png"),
	);
	expect(ready.container.querySelector("[data-ground]")).toBeNull();
});

// #1087: after a Baron or an elder falls, the pit's timer already names the
// next one («Barón en 06:00»); the buff beside it must not say «Barón» again.
test("a pit never names its objective twice: the buff reads as a buff", async () => {
	await renderMap(
		{
			blue: teamMap({ ...intact, buffs: { ...intact.buffs, baron: 3 } }, 60),
			red: teamMap({ ...intact, buffs: { ...intact.buffs, elder: 2 } }, 60),
		},
		{
			pits: {
				dragon: { objective: "elder", at: 400, until: null },
				baron: { objective: "baron", at: 420, until: null },
			},
			second: 60,
		},
	);
	for (const pit of ["baron", "dragon"]) {
		const mark = document.querySelector<HTMLElement>(`[data-pit=${pit}]`);
		const name = pit === "baron" ? "Barón" : "Dragón anciano";
		const times = mark?.textContent?.split(name).length;
		// Once, in the timer: the buff reads «Buff», its name is for screen readers.
		expect(times, mark?.textContent ?? "").toBe(2);
	}
});
