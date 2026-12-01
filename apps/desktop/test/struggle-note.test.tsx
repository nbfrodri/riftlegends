import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { StruggleNote } from "../src/renderer/match/struggle-note";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Struggled = NonNullable<MatchEvent["struggled"]>;
type Struggle = Struggled["blue"][number];
const lineups: Record<Side, Record<Role, string>> = {
	blue: {
		top: "Kiin",
		jungle: "Canyon",
		mid: "Chovy",
		bot: "Ruler",
		support: "Duro",
	},
	red: { top: "Bin", jungle: "Xun", mid: "Knight", bot: "Elk", support: "ON" },
};
const players = new Map(
	(["blue", "red"] as const).flatMap((side) =>
		Object.entries(lineups[side]).map(([role, handle]) => [
			`${side}-${role}`,
			{
				handle,
				side,
				role: role as Role,
				champion: "Ahri",
				championName: "Ahri",
			},
		]),
	),
);
const note = (
	blue: Struggle[],
	red: Struggle[] = [],
	side: MatchEvent["side"] = "red",
) => (
	<StruggleNote event={{ side, struggled: { blue, red } }} players={players} />
);
/** The words of the note; icons and portraits are read by their names. */
const text = () => {
	const line = document.querySelector("p")?.cloneNode(true) as HTMLElement;
	for (const img of line.querySelectorAll("[role=img]")) img.remove();
	return line.textContent;
};

test("names the player who felt the pressure, in Spanish (#769)", async () => {
	await renderInLocale(
		note([], [{ role: "mid", cause: "composure" }]),
		"es-ES",
	);
	expect(text()).toBe("Knight acusó la presión.");
});

test("reads in English", async () => {
	await renderInLocale(note([], [{ role: "mid", cause: "composure" }]));
	expect(text()).toBe("Knight felt the pressure.");
});

test("shows each player like the kill lines: role icon, portrait and name", async () => {
	await renderInLocale(
		note([], [{ role: "mid", cause: "composure" }]),
		"es-ES",
	);
	const line = document.querySelector("p") as HTMLElement;
	expect(within(line).getByRole("img", { name: "Mid" })).toBeTruthy();
	expect(within(line).getByRole("img", { name: "Ahri" })).toBeTruthy();
	expect(within(line).getByText("Knight").tagName).toBe("B");
});

test.each([
	["resilience", "top", "Bin no se levantó tras dos derrotas."],
	["focus", "bot", "Elk perdió la concentración."],
	["communication", "support", "ON coordinó mal la jugada."],
	["experience", "jungle", "Xun acusó la falta de experiencia."],
] as const)("names the cause %s in words", async (cause, role, sentence) => {
	await renderInLocale(note([], [{ role, cause }]), "es-ES");
	expect(text()).toBe(sentence);
});

test.each([
	["resilience", "Bin didn't bounce back from two losses."],
	["focus", "Bin lost focus."],
	["communication", "Bin miscommunicated on the play."],
	["experience", "Bin lacked experience."],
] as const)("names the cause %s in English", async (cause, sentence) => {
	await renderInLocale(note([], [{ role: "top", cause }]));
	expect(text()).toBe(sentence);
});

test("joins the players with the same cause and the causes with words", async () => {
	await renderInLocale(
		note(
			[],
			[
				{ role: "top", cause: "composure" },
				{ role: "mid", cause: "composure" },
				{ role: "support", cause: "communication" },
			],
		),
		"es-ES",
	);
	expect(text()).toBe(
		"Bin y Knight acusaron la presión y ON coordinó mal la jugada.",
	);
});

test("starts with the side that had more and then tells the other team", async () => {
	await renderInLocale(
		note(
			[{ role: "jungle", cause: "composure" }],
			[
				{ role: "mid", cause: "composure" },
				{ role: "support", cause: "communication" },
			],
			"blue",
		),
		"es-ES",
	);
	expect(text()).toBe(
		"Knight acusó la presión y ON coordinó mal la jugada. En el otro equipo, Canyon acusó la presión.",
	);
});

test("on a tie, the side of the event comes first, in English too", async () => {
	await renderInLocale(
		note(
			[{ role: "mid", cause: "focus" }],
			[{ role: "mid", cause: "composure" }],
			"red",
		),
	);
	expect(text()).toBe(
		"Knight felt the pressure. On the other side, Chovy lost focus.",
	);
});

test("without the player's data, the role names him", async () => {
	await renderInLocale(
		<StruggleNote
			event={{
				side: "blue",
				struggled: { blue: [{ role: "jungle", cause: "focus" }], red: [] },
			}}
			players={new Map()}
		/>,
		"es-ES",
	);
	expect(text()).toBe("Jungla perdió la concentración.");
});

test("the screen reader hears the whole note", async () => {
	await renderInLocale(
		note([], [{ role: "mid", cause: "composure" }]),
		"es-ES",
	);
	const line = screen.getByText(/acusó la presión/);
	expect(line.closest("[aria-hidden='true']")).toBeNull();
	expect(line.className).not.toContain("sr-only");
});

test("shows nothing without the field", async () => {
	const { container } = await renderInLocale(
		<StruggleNote
			event={{ side: "blue", struggled: undefined }}
			players={players}
		/>,
	);
	expect(container.textContent).toBe("");
});

test("never uses the middle dot", async () => {
	const { container } = await renderInLocale(
		note(
			[
				{ role: "top", cause: "composure" },
				{ role: "mid", cause: "focus" },
			],
			[{ role: "bot", cause: "experience" }],
		),
		"es-ES",
	);
	expect(container.textContent).not.toContain("·");
});
