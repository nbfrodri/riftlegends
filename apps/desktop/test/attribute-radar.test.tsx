import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { AttributeRadar } from "../src/renderer/attribute-radar";
import { renderWithDraftCore } from "./draft-core";

afterEach(cleanup);

const attributes = (
	value: number,
	rest: Partial<Record<PlayerAttribute, number>> = {},
) => ({
	...(Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, value]),
	) as Record<PlayerAttribute, number>),
	...rest,
});

// Lane (70 + 71 + 71 + 71 + 71) / 5 = 70.8, so 71.
const faker = {
	handle: "Faker",
	attributes: attributes(80, {
		lanes: 70,
		farming: 71,
		waves: 71,
		lanePressure: 71,
		matchupKnowledge: 71,
	}),
	estimated: ["composure", "focus"] as const,
};
const chovy = {
	handle: "Chovy",
	attributes: attributes(60, { teamfight: 90 }),
};

const items = (list: HTMLElement) =>
	within(list)
		.getAllByRole("listitem")
		.map((item) => item.textContent);

describe("attribute radar (#858)", () => {
	test("reads each area with its average, one axis per area of the card", async () => {
		await renderWithDraftCore(<AttributeRadar players={[faker]} />);
		const list = screen.getByRole("list", { name: "Profile by area: Faker" });
		expect(items(list)).toEqual([
			"Lane: 71",
			"Map: 80",
			"Fight: 80",
			"Mental: 80, includes estimated attributes",
			"Team: 80",
		]);
		// One player: no legend.
		expect(screen.queryByRole("list", { name: "Legend" })).toBeNull();
	});

	test("compares with a second player, reading both values and a legend", async () => {
		await renderWithDraftCore(<AttributeRadar players={[faker, chovy]} />);
		const list = screen.getByRole("list", {
			name: "Profile by area: Faker and Chovy",
		});
		// Fight: (90 + 60 + 60 + 60 + 60) / 5 = 66.
		expect(items(list)).toEqual([
			"Lane: Faker 71, Chovy 60",
			"Map: Faker 80, Chovy 60",
			"Fight: Faker 80, Chovy 66",
			"Mental: Faker 80 (includes estimated attributes), Chovy 60",
			"Team: Faker 80, Chovy 60",
		]);
		const legend = screen.getByRole("list", { name: "Legend" });
		expect(items(legend)).toEqual(["Faker", "Chovy"]);
	});

	test("draws up to four players, each with its own colour in the legend (plan 42, E7)", async () => {
		const others = ["Zeka", "Bdd"].map((handle, index) => ({
			handle,
			attributes: attributes(50 + index * 10),
		}));
		const { container } = await renderWithDraftCore(
			<AttributeRadar players={[faker, chovy, ...others]} size={300} />,
		);
		const list = screen.getByRole("list", {
			name: "Profile by area: Faker, Chovy, Zeka, and Bdd",
		});
		expect(items(list)[1]).toBe("Map: Faker 80, Chovy 60, Zeka 50, Bdd 60");
		const legend = screen.getByRole("list", { name: "Legend" });
		expect(items(legend)).toEqual(["Faker", "Chovy", "Zeka", "Bdd"]);
		const swatches = [
			...legend.querySelectorAll('[data-slot="series-swatch"]'),
		].map((swatch) => swatch.className);
		expect(new Set(swatches).size).toBe(4);
		expect(container.querySelectorAll(".recharts-radar-polygon").length).toBe(
			4,
		);
	});

	test("reads the same in Spanish", async () => {
		await renderWithDraftCore(
			<AttributeRadar players={[faker, chovy]} />,
			"es-ES",
		);
		const list = screen.getByRole("list", {
			name: "Perfil por áreas: Faker y Chovy",
		});
		expect(items(list)[3]).toBe(
			"Mental: Faker 80 (incluye atributos estimados), Chovy 60",
		);
	});

	test("hides the drawing from screen readers, which read the list instead", async () => {
		const { container } = await renderWithDraftCore(
			<AttributeRadar players={[faker, chovy]} />,
		);
		const chart = container.querySelector('[data-slot="radar-chart"]');
		expect(chart?.getAttribute("aria-hidden")).toBe("true");
	});
});

describe("radar axis tooltips (#858)", () => {
	test("each axis names the attributes it averages and which are estimated", async () => {
		const { container } = await renderWithDraftCore(
			<AttributeRadar players={[faker, chovy]} size={300} />,
		);
		const ticks = [
			...container.querySelectorAll('[data-slot="radar-axis"]'),
		] as HTMLElement[];
		expect(ticks.map((tick) => tick.dataset.tooltipHeading)).toEqual([
			"Lane",
			"Map",
			"Fight",
			"Mental",
			"Team",
		]);
		expect(ticks[0]?.dataset.tooltip).toBe(
			"Average of Laning, Farming, Wave management, Lane pressure, and Matchups.",
		);
		expect(ticks[3]?.dataset.tooltip).toBe(
			"Average of Composure, Mental resilience, Experience, Consistency, and Focus. Estimated for Faker: Composure and Focus.",
		);
	});

	test("an axis says once which players share the same estimates, and when all are estimated", async () => {
		const mental = [
			"composure",
			"resilience",
			"experience",
			"consistency",
			"focus",
		] as const;
		const both = [
			{ ...faker, estimated: [...mental, "lanes"] as const },
			{ ...chovy, estimated: [...mental, "lanes"] as const },
		] as const;
		const { container } = await renderWithDraftCore(
			<AttributeRadar players={both} size={300} />,
			"es-ES",
		);
		const ticks = [
			...container.querySelectorAll('[data-slot="radar-axis"]'),
		] as HTMLElement[];
		expect(ticks[0]?.dataset.tooltip).toBe(
			"Media de Líneas, Farming, Gestión de oleadas, Presión de línea y Matchups. Estimados en Faker y Chovy: Líneas.",
		);
		expect(ticks[3]?.dataset.tooltip).toBe(
			"Media de Temple, Resistencia mental, Experiencia, Constancia y Concentración. Todos son estimados en Faker y Chovy.",
		);
	});
});
