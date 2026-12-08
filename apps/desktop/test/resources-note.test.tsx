import type { MatchEvent } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { EventPlayer } from "../src/renderer/match/event-player";
import { ResourcesNote } from "../src/renderer/match/resources-note";
import { renderInLocale } from "./render-in-locale";

/** Whether the ultimate icons are cached (#1183); off by default. */
const cache = vi.hoisted(() => ({ icons: false }));
vi.mock("../src/renderer/assets", async (original) => ({
	...(await original<typeof import("../src/renderer/assets")>()),
	useAssetSrc: (source: string, path: string) =>
		cache.icons ? `rift-asset://${source}/${path}` : undefined,
}));

afterEach(() => {
	cleanup();
	cache.icons = false;
});

/** The whole sentence is the marker's accessible name (#1014). */
const said = (sentence: string) => screen.getByRole("img", { name: sentence });

type Role = "top" | "jungle" | "mid" | "bot" | "support";
const ult = (role: Role) => ({ role, resource: "ult" as const });
const note = (
	kind: MatchEvent["kind"],
	blue: Role[],
	red: Role[],
	side: MatchEvent["side"] = "red",
) => (
	<ResourcesNote
		event={{
			kind,
			side,
			onCooldown:
				blue.length + red.length > 0
					? { blue: blue.map(ult), red: red.map(ult) }
					: undefined,
		}}
	/>
);

test("says who fought without an ultimate, in Spanish (#339)", async () => {
	await renderInLocale(note("fight", ["jungle"], []), "es-ES");
	expect(said("Pelearon sin la ulti de su jungla.")).toBeTruthy();
});

test("lists every ultimate on cooldown of the side that missed more", async () => {
	await renderInLocale(note("fight", ["support"], ["jungle", "mid"]), "es-ES");
	expect(
		said(
			"Pelearon sin las ultis de su jungla y su mid. Los rivales no tenían la ulti de su support.",
		),
	).toBeTruthy();
});

test("reads in English", async () => {
	await renderInLocale(note("fight", ["bot"], []));
	expect(said("Fought without the ultimate of their ADC.")).toBeTruthy();
});

test("an objective is contested, not fought", async () => {
	await renderInLocale(note("baron", [], ["mid"]), "es-ES");
	expect(said("Disputaron sin la ulti de su mid.")).toBeTruthy();
});

test("shows nothing when every ultimate was ready, and never the middle dot", async () => {
	const { container } = await renderInLocale(note("fight", [], []));
	expect(container.textContent).toBe("");
	cleanup();
	const full = await renderInLocale(
		note("fight", ["jungle"], ["support"]),
		"es-ES",
	);
	expect(full.container.innerHTML).not.toContain("·");
});

test("leaves out a role both sides were missing, and says nothing if that was all", async () => {
	const { container } = await renderInLocale(
		note("baron", ["top"], ["top"]),
		"es-ES",
	);
	expect(container.textContent).toBe("");
	cleanup();
	await renderInLocale(
		note("fight", ["top", "mid"], ["top", "jungle"]),
		"es-ES",
	);
	expect(
		said(
			"Pelearon sin la ulti de su jungla. Los rivales no tenían la ulti de su mid.",
		),
	).toBeTruthy();
});

test("names the rivals' different missing ultimate in English too", async () => {
	await renderInLocale(note("fight", ["bot"], ["jungle"], "blue"));
	expect(
		said(
			"Fought without the ultimate of their ADC. The other side was missing the ultimate of their jungle.",
		),
	).toBeTruthy();
});

type Item = { role: Role; resource: "ult" | "flash" | "teleport" | "barrier" };
const withSpells = (
	kind: MatchEvent["kind"],
	blue: Item[],
	red: Item[],
	side: MatchEvent["side"] = "red",
) => <ResourcesNote event={{ kind, side, onCooldown: { blue, red } }} />;

test("names the spells missing next to the ultimates, in Spanish (#374)", async () => {
	await renderInLocale(
		withSpells(
			"fight",
			[
				{ role: "jungle", resource: "ult" },
				{ role: "mid", resource: "flash" },
				{ role: "support", resource: "flash" },
			],
			[{ role: "bot", resource: "barrier" }],
		),
		"es-ES",
	);
	expect(
		said(
			"Pelearon sin la ulti de su jungla y los flash de su mid y su support. Los rivales no tenían la barrera de su ADC.",
		),
	).toBeTruthy();
});

test("says a gank was played without Flash (#374)", async () => {
	await renderInLocale(
		withSpells("gank", [], [{ role: "mid", resource: "flash" }]),
		"es-ES",
	);
	expect(said("Llegaron al gank sin el flash de su mid.")).toBeTruthy();
	cleanup();
	await renderInLocale(
		withSpells("gank", [], [{ role: "mid", resource: "flash" }]),
	);
	expect(
		said("Went into the gank without the Flash of their mid."),
	).toBeTruthy();
});

test("leaves out a spell both sides were missing in the same role, not the same spell in another role (#374)", async () => {
	const { container } = await renderInLocale(
		withSpells(
			"fight",
			[{ role: "top", resource: "teleport" }],
			[{ role: "top", resource: "teleport" }],
		),
		"es-ES",
	);
	expect(container.textContent).toBe("");
	cleanup();
	await renderInLocale(
		withSpells(
			"fight",
			[
				{ role: "top", resource: "teleport" },
				{ role: "mid", resource: "flash" },
			],
			[
				{ role: "top", resource: "teleport" },
				{ role: "top", resource: "flash" },
			],
			"blue",
		),
		"es-ES",
	);
	expect(
		said(
			"Pelearon sin el flash de su mid. Los rivales no tenían el flash de su top.",
		),
	).toBeTruthy();
});

test("never says the rivals were missing it too, nor uses the middle dot (#374)", async () => {
	const { container } = await renderInLocale(
		withSpells(
			"fight",
			[{ role: "mid", resource: "flash" }],
			[{ role: "top", resource: "ult" }],
			"blue",
		),
		"es-ES",
	);
	expect(
		said(
			"Pelearon sin el flash de su mid. Los rivales no tenían la ulti de su top.",
		),
	).toBeTruthy();
	expect(container.innerHTML).not.toMatch(/tampoco|·/);
	cleanup();
	await renderInLocale(
		withSpells(
			"baron",
			[
				{ role: "top", resource: "teleport" },
				{ role: "mid", resource: "teleport" },
			],
			[],
		),
	);
	expect(
		said("Contested without the Teleports of their top and their mid."),
	).toBeTruthy();
});

/** #1183: who plays each role, so each ultimate shows its champion's icon. */
const players = new Map<string, EventPlayer>(
	(["top", "jungle", "mid", "bot", "support"] as const).flatMap((role) =>
		(["blue", "red"] as const).map((side) => [
			`${side}-${role}`,
			{
				role,
				side,
				handle: `${side} ${role}`,
				champion: `${side}${role}`,
				championName: `${role} of ${side}`,
			},
		]),
	),
);
const withIcons = (blue: Role[], red: Role[]) => (
	<ResourcesNote
		event={{
			kind: "fight",
			side: "red",
			onCooldown: { blue: blue.map(ult), red: red.map(ult) },
		}}
		players={players}
	/>
);

test("#1183: each missing ultimate shows its champion's icon next to the role", async () => {
	cache.icons = true;
	const { container } = await renderInLocale(withIcons(["mid"], ["jungle"]));
	const group = container.querySelector("[data-resource=ult]");
	expect(
		[...(group?.querySelectorAll("img") ?? [])]
			.map((img) => img.getAttribute("src"))
			.filter((src) => src?.includes("/ults/")),
	).toEqual([
		"rift-asset://cdragon/ults/redjungle.png",
		"rift-asset://cdragon/ults/bluemid.png",
	]);
	expect(group?.textContent).not.toContain("Ult");
	// The sentence stays the accessible name.
	expect(
		said(
			"Fought without the ultimate of their mid. The other side was missing the ultimate of their jungle.",
		),
	).toBeTruthy();
});

test("#1183: without icons the word Ult stays, as before", async () => {
	const { container } = await renderInLocale(withIcons(["mid"], []));
	expect(container.querySelector("img")).toBeNull();
	expect(container.querySelector("[data-resource=ult]")?.textContent).toContain(
		"Ult",
	);
});
