import type { MatchEvent } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { StruggleNote } from "../src/renderer/match/struggle-note";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Struggled = NonNullable<MatchEvent["struggled"]>;
type Struggle = Struggled["blue"][number];
const note = (
	blue: Struggle[],
	red: Struggle[] = [],
	side: MatchEvent["side"] = "red",
) => <StruggleNote event={{ side, struggled: { blue, red } }} />;

test("says who felt the pressure, in Spanish (#769)", async () => {
	await renderInLocale(note([{ role: "mid", cause: "composure" }]), "es-ES");
	expect(screen.getByText("Su mid acusó la presión.")).toBeTruthy();
});

test("reads in English", async () => {
	await renderInLocale(note([{ role: "mid", cause: "composure" }]));
	expect(screen.getByText("Their mid felt the pressure.")).toBeTruthy();
});

test.each([
	["resilience", "top", "Su top no se levantó tras dos derrotas."],
	["focus", "bot", "Su ADC perdió la concentración."],
	["communication", "support", "Su support coordinó mal la jugada."],
	["experience", "jungle", "Su jungla acusó la falta de experiencia."],
] as const)("names the cause %s in words", async (cause, role, text) => {
	await renderInLocale(note([{ role, cause }]), "es-ES");
	expect(screen.getByText(text)).toBeTruthy();
});

test.each([
	["resilience", "Their top didn't bounce back from two losses."],
	["focus", "Their top lost focus."],
	["communication", "Their top miscommunicated on the play."],
	["experience", "Their top lacked experience."],
] as const)("names the cause %s in English", async (cause, text) => {
	await renderInLocale(note([{ role: "top", cause }]));
	expect(screen.getByText(text)).toBeTruthy();
});

test("joins the roles with the same cause and the causes with words", async () => {
	await renderInLocale(
		note([
			{ role: "top", cause: "composure" },
			{ role: "mid", cause: "composure" },
			{ role: "bot", cause: "focus" },
		]),
		"es-ES",
	);
	expect(
		screen.getByText(
			"Su top y su mid acusaron la presión y su ADC perdió la concentración.",
		),
	).toBeTruthy();
});

test("starts with the side that had more and then tells the other team", async () => {
	await renderInLocale(
		note(
			[{ role: "support", cause: "communication" }],
			[
				{ role: "top", cause: "resilience" },
				{ role: "jungle", cause: "resilience" },
			],
			"blue",
		),
		"es-ES",
	);
	expect(
		screen.getByText(
			"Su top y su jungla no se levantaron tras dos derrotas. En el otro equipo, su support coordinó mal la jugada.",
		),
	).toBeTruthy();
});

test("on a tie, the side of the event comes first, in English too", async () => {
	await renderInLocale(
		note(
			[{ role: "mid", cause: "focus" }],
			[{ role: "mid", cause: "composure" }],
			"red",
		),
	);
	expect(
		screen.getByText(
			"Their mid felt the pressure. On the other side, their mid lost focus.",
		),
	).toBeTruthy();
});

test("the screen reader hears the whole note", async () => {
	await renderInLocale(note([{ role: "mid", cause: "composure" }]), "es-ES");
	const text = screen.getByText("Su mid acusó la presión.");
	expect(text.closest("[aria-hidden='true']")).toBeNull();
	expect(text.className).not.toContain("sr-only");
});

test("shows nothing without the field", async () => {
	const { container } = await renderInLocale(
		<StruggleNote event={{ side: "blue", struggled: undefined }} />,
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
