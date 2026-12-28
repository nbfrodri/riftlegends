import type { ContentDatabase } from "@rift-legends/contracts";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// The preseason report of the squad and the ages in the card (plan 16, E17 and
// E18; #1434).

const careers = careersCore();
afterEach(cleanup);

type Player = ContentDatabase["players"][number];
type Development = NonNullable<Player["development"]>;

const CHANGES = {
	mechanics: [71, -150, 25, 0, 0],
	macro: [82, 100, 0, -20, 0],
} as const;
const last = (levelBefore: number): Development["last"] => ({
	levelBefore,
	changes: { mechanics: [...CHANGES.mechanics], macro: [...CHANGES.macro] },
});

/** Forge's mid at 80 and her top at 75, and the rest without changes. */
async function show(
	age: number,
	{
		locale = "es-ES",
		preseason = true,
		levels = { mid: 82, top: 71 },
		peak = { min: 24, max: 24 },
	} = {},
) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withView(apis, "career.overview", (view) => {
		if (!view) return view;
		const { preseason: _, ...rest } = view;
		return preseason ? { ...rest, preseason: true } : rest;
	});
	const own: Record<string, Partial<Player> & { before: number }> = {
		"forge-mid": { level: 80, before: levels.mid },
		"forge-top": { level: 75, before: levels.top },
	};
	withView(apis, "content.database", (view) => ({
		...view,
		players: view.players.map((player): Player => {
			const { before, ...changed } = own[player.id] ?? {};
			const rival = player.team !== "forge";
			return {
				...player,
				...changed,
				attributes: { ...player.attributes, mechanics: 71, macro: 82 },
				development: {
					age,
					estimated: true,
					peak,
					...((before !== undefined || rival) && { last: last(before ?? 70) }),
				},
			};
		}),
	}));
	return openCareer({ ...careers, apis: () => apis }, locale);
}

const TITLE = "Evolución de la plantilla";
type User = Awaited<ReturnType<typeof show>>["user"];
async function openReport(user: User, name = TITLE) {
	await user.click(await screen.findByRole("button", { name }));
	return within(screen.getByRole("dialog", { name }));
}
const rowOf = (report: ReturnType<typeof within>, handle: string) =>
	report.getByRole("row", { name: new RegExp(handle) });

test.each([
	[
		"es-ES",
		TITLE,
		"Mecánicas, baja a 71",
		"Macro, sube a 82",
		"Edad estimada (32 años) resta 1,5. Ética de trabajo aporta 0,25.",
	],
	[
		"en-US",
		"Squad development",
		"Mechanics, down to 71",
		"Macro, up to 82",
		"Estimated age (32 years) subtracts 1.5. Work ethic adds 0.25.",
	],
])(
	"E17: only changed teammates, each figure with its causes (%s)",
	async (locale, name, down, up, causes) => {
		const { user } = await show(32, { locale });
		const report = await openReport(user, name);
		const [, ...rows] = report.getAllByRole("row");
		expect(rows).toHaveLength(2);
		const row = within(rowOf(report, "Kilnara"));
		expect(row.getByRole("img", { name: up })).toBeTruthy();
		const change = row.getByRole("img", { name: down });
		expect(change.getAttribute("aria-description")).toBe(causes);
		await user.hover(change);
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toContain(causes.split(" (")[0]);
	},
);

test("E17: whoever gained most goes first, with the level they had", async () => {
	const { user } = await show(23);
	const report = await openReport(user);
	const [, first, second] = report.getAllByRole("row");
	if (!first || !second) throw new Error("two players changed");
	expect(
		within(first).getByRole("img", { name: "Antes: 71" }).textContent,
	).toBe("4");
	expect(
		within(second).getByRole("img", { name: "Antes: 82" }).textContent,
	).toBe("2");
	expect(within(second).getByText("Kilnara")).toBeTruthy();
});

test("E17: a level that stays has no arrow", async () => {
	const { user } = await show(23, { levels: { mid: 80, top: 71 } });
	const report = await openReport(user);
	expect(report.getAllByRole("img", { name: /^Antes/ })).toHaveLength(1);
});

test("E17: the arrow keys go along the figures of a player", async () => {
	const { user } = await show(32);
	const report = await openReport(user);
	const row = rowOf(report, "Kilnara");
	fireEvent.keyDown(document.body, { key: "Tab" });
	row.focus();
	expect((await screen.findByRole("tooltip")).textContent).toBe("Antes: 82");
	await user.keyboard("{ArrowRight}");
	expect((await screen.findByRole("tooltip")).textContent).toContain(
		"Mecánicas",
	);
});

test("E17: a name opens the card on its attributes, over the report", async () => {
	const { user } = await show(32);
	const report = await openReport(user);
	const name = report.getByRole("button", { name: "Kilnara" });
	await user.click(name);
	const card = within(screen.getByRole("dialog", { name: /Kilnara/ }));
	const wheel = card.getByRole("slider");
	wheel.focus();
	// Up to the first thing of the wheel that changed.
	for (let step = 0; step < 25; step++) {
		if (wheel.getAttribute("aria-valuetext")?.includes("Macro, sube a 82"))
			break;
		await user.keyboard("{ArrowRight}");
	}
	expect(wheel.getAttribute("aria-valuetext")).toContain(
		"Última pretemporada: Macro, sube a 82. Edad estimada (32 años) aporta 1. Techo resta 0,2.",
	);
	expect(card.getByText("Última pretemporada")).toBeTruthy();
	wheel.blur();
	name.focus();
	await user.click(card.getByRole("button", { name: /^Cerrar/ }));
	expect(document.activeElement).toBe(name);
	await user.click(report.getByRole("button", { name: "Cerrar" }));
	expect(document.activeElement).toBe(
		screen.getByRole("button", { name: TITLE }),
	);
});

test.each([
	[17, ["Aún mejora", "Aún mejora", "Aún mejora", "Aún mejora"]],
	[
		22,
		["En su mejor momento", "En su mejor momento", "Aún mejora", "Aún mejora"],
	],
	[32, ["Va a menos", "Va a menos", "Va a menos", "En su mejor momento"]],
])("E18: the stage of each group at %i", async (age, stages) => {
	const { user } = await show(age);
	const report = await openReport(user);
	await user.click(report.getByRole("button", { name: "Kilnara" }));
	const card = within(screen.getByRole("dialog", { name: /Kilnara/ }));
	expect(card.getByText(`~${age} años`)).toBeTruthy();
	for (const [index, group] of [
		"Mecánicas",
		"Línea",
		"Lectura",
		"Veteranía",
	].entries())
		expect(
			card.getByRole("listitem", { name: `${group}: ${stages[index]}` }),
		).toBeTruthy();
});

test.each([
	[{ min: 24, max: 24 }, "Pico: 24 años", null],
	[{ min: 24, max: 27 }, "Pico: 24–27 años", "Estimado"],
])("the peak %o reads «%s»", async (peak, text, description) => {
	const { user } = await show(22, { peak });
	const report = await openReport(user);
	await user.click(report.getByRole("button", { name: "Kilnara" }));
	expect(screen.getByText(text).getAttribute("aria-description")).toBe(
		description,
	);
});

test("E17: the report leaves Home after preseason", async () => {
	await show(32, { preseason: false });
	expect(screen.queryByRole("button", { name: TITLE })).toBeNull();
});
