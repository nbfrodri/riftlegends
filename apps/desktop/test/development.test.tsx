import type { ContentDatabase } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

const careers = careersCore();
afterEach(cleanup);

async function show(age: number, locale: string, preseason = true) {
	careers.create({ name: "Forge" });
	const apis = careers.apis();
	withView(apis, "career.overview", (view) => view && { ...view, preseason });
	withView(apis, "content.database", (view) => ({
		...view,
		players: view.players.map<ContentDatabase["players"][number]>((player) => ({
			...player,
			development: {
				age,
				estimated: true,
				peak: { min: 24, max: age === 17 ? 27 : 24 },
				...(player.id === "forge-mid" || player.team !== "forge"
					? {
							changes: {
								mechanics: [71, -150, 25, 0, 0],
								macro: [82, 100, 0, -20, 0],
							},
						}
					: {}),
			},
		})),
	}));
	return openCareer({ ...careers, apis: () => apis }, locale);
}

test.each([
	[
		"es-ES",
		"Evolución de la plantilla",
		"Mecánicas, baja a 71",
		"Macro, sube a 82",
		"Edad estimada",
		"Ética de trabajo",
	],
	[
		"en-US",
		"Squad development",
		"Mechanics, down to 71",
		"Macro, up to 82",
		"Estimated age",
		"Work ethic",
	],
])(
	"E17: only changed teammates and their causes (%s)",
	async (locale, name, down, up, age, ethic) => {
		const { user } = await show(32, locale);
		await user.click(await screen.findByRole("button", { name }));
		const report = within(screen.getByRole("dialog", { name }));
		expect(report.getAllByRole("button")).toHaveLength(2);
		expect(report.getByRole("img", { name: up })).toBeTruthy();
		const change = report.getByRole("img", { name: down });
		expect(change.tabIndex).toBe(0);
		await user.hover(change);
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toContain(age);
		expect(tooltip.textContent).toContain(ethic);
		await user.click(report.getByRole("button", { name: "Kilnara" }));
		expect(await screen.findByText(/^(Peak|Pico): 24 /)).toBeTruthy();
		const icon = screen.getByRole("img", { name: down });
		expect(icon.getAttribute("aria-description")).toContain(ethic);
		await user.keyboard("{Escape}");
		expect(screen.getByRole("dialog", { name })).toBeTruthy();
		await user.keyboard("{Escape}");
		expect(document.activeElement).toBe(screen.getByRole("button", { name }));
	},
);

test.each([17, 32])("E18: age stages at %i", async (age) => {
	const { user } = await show(age, "es-ES");
	await user.click(
		await screen.findByRole("button", { name: "Evolución de la plantilla" }),
	);
	await user.click(screen.getByRole("button", { name: "Kilnara" }));
	expect(screen.getByText(`~${age} años`)).toBeTruthy();
	if (age === 32) expect(screen.getByText("En su mejor momento")).toBeTruthy();
	expect(
		screen.getAllByText(age === 17 ? "Aún mejora" : "Va a menos"),
	).toHaveLength(age === 17 ? 4 : 3);
	expect(
		screen.getByText(
			age === 17 ? "Pico: 24–27 años (estimado)" : "Pico: 24 años",
		),
	).toBeTruthy();
});

test("E17: the report leaves Home after preseason", async () => {
	await show(32, "es-ES", false);
	expect(
		screen.queryByRole("button", { name: "Evolución de la plantilla" }),
	).toBeNull();
});
