import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { NumbersNote } from "../src/renderer/match/numbers-note";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

/** The whole sentence is the marker's accessible name (#1014). */
const said = (sentence: string) => screen.getByRole("img", { name: sentence });

const note = (
	kind: MatchEvent["kind"],
	down: MatchEvent["down"],
	side: MatchEvent["side"] = "red",
	/** Who was dead as it began; by default, everyone who was missing. */
	dead: Record<Side, readonly Role[]> = down ?? { blue: [], red: [] },
) => (
	<NumbersNote
		event={{ kind, side, down }}
		dead={dead}
		names={{ blue: "Forge", red: "Shoal" }}
		ids={{ blue: "forge", red: "shoal" }}
	/>
);

test("says how many fought and who was missing, in Spanish", async () => {
	await renderInLocale(note("fight", { blue: ["jungle"], red: [] }), "es-ES");
	expect(
		said(
			"Pelearon 4 contra 5: su jungla estaba muerto. Forge estaba en inferioridad.",
		),
	).toBeTruthy();
});

test("starts with the short side and lists every one that was down", async () => {
	await renderInLocale(
		note("fight", { blue: [], red: ["jungle", "mid"] }, "blue"),
		"es-ES",
	);
	expect(
		said(
			"Pelearon 3 contra 5: su jungla y su mid estaban muertos. Shoal estaba en inferioridad.",
		),
	).toBeTruthy();
});

test("reads in English", async () => {
	await renderInLocale(note("fight", { blue: ["bot"], red: [] }));
	expect(
		said("Fought 4 against 5: their ADC was dead. Forge was outnumbered."),
	).toBeTruthy();
});

test("names the rivals' missing players too when both were short", async () => {
	await renderInLocale(
		note("fight", { blue: ["jungle"], red: ["support"] }),
		"es-ES",
	);
	expect(
		said(
			"Pelearon 4 contra 4: su support estaba muerto. Los rivales tampoco tenían a su jungla.",
		),
	).toBeTruthy();
});

test("an objective is disputed, not fought", async () => {
	await renderInLocale(note("baron", { blue: ["jungle"], red: [] }), "es-ES");
	expect(
		said(
			"Disputaron 4 contra 5: su jungla estaba muerto. Forge estaba en inferioridad.",
		),
	).toBeTruthy();
});

test("a lane without its laner has no contest", async () => {
	await renderInLocale(note("lane", { blue: ["top"], red: [] }), "es-ES");
	const marker = said("Sin disputa: su top estaba muerto.");
	// #1014: the short label and the dimmed icon of the one who was missing.
	expect(marker.textContent).toBe("Sin disputa");
	expect(
		[...marker.querySelectorAll<HTMLElement>("[data-role]")].map(
			(icon) => `${icon.dataset.role}${"missing" in icon.dataset ? "-" : ""}`,
		),
	).toEqual(["top-"]);
});

test.each([
	[
		"es-ES",
		"Pelearon 4 contra 5: su jungla no estaba disponible. Forge estaba en inferioridad.",
	],
	[
		"en-US",
		"Fought 4 against 5: their jungle was not available. Forge was outnumbered.",
	],
])(
	"#2023: a player busy elsewhere is not said to be dead (%s)",
	async (locale, sentence) => {
		await renderInLocale(
			note("fight", { blue: ["jungle"], red: [] }, "red", {
				blue: [],
				red: [],
			}),
			locale,
		);
		expect(said(sentence)).toBeTruthy();
	},
);

test.each([
	[
		"es-ES",
		"Pelearon 1 contra 5: su top y su mid estaban muertos y su jungla y su ADC no estaban disponibles. Forge estaba en inferioridad.",
	],
	[
		"en-US",
		"Fought 1 against 5: their top and their mid were dead and their jungle and their ADC were not available. Forge was outnumbered.",
	],
])(
	"#2023: the dead and the busy of a side are told apart (%s)",
	async (locale, sentence) => {
		await renderInLocale(
			note("fight", { blue: ["top", "jungle", "mid", "bot"], red: [] }, "red", {
				blue: ["top", "mid"],
				red: [],
			}),
			locale,
		);
		expect(said(sentence)).toBeTruthy();
	},
);

test("#2023: a lane whose laner was busy has no contest and no dead", async () => {
	await renderInLocale(
		note("lane", { blue: ["top"], red: [] }, "red", { blue: [], red: [] }),
		"es-ES",
	);
	expect(said("Sin disputa: su top no estaba disponible.")).toBeTruthy();
});

test("shows nothing when everyone was up", async () => {
	const { container } = await renderInLocale(note("fight", undefined));
	expect(container.textContent).toBe("");
});

test("never uses the middle dot", async () => {
	const { container } = await renderInLocale(
		note("fight", { blue: ["jungle"], red: ["support"] }),
		"es-ES",
	);
	expect(container.innerHTML).not.toContain("·");
});
