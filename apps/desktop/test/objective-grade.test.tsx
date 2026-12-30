import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { careersCore } from "./careers-core";
import { openCareer } from "./open-career";
import { withView } from "./with-view";

// #2236: Inicio says how near each verdict was, under met or missed.

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();

test.each([
	["es-ES", "missed", "onePlace", "No cumplido", "A un puesto"],
	["es-ES", "missed", "oneRound", "No cumplido", "A una ronda"],
	["es-ES", "met", "champion", "Cumplido", "Campeones"],
	["en-US", "missed", "onePlace", "Missed", "One place short"],
] as const)(
	"Inicio (%s) says a verdict %s by %s",
	async (locale, status, grade, word, how) => {
		careers.create({ name: "Forge 2026" });
		await openCareer(
			{
				...careers,
				apis() {
					const apis = careers.apis();
					withView(
						apis,
						"career.overview",
						(view) =>
							view && {
								...view,
								objectives: [
									{
										id: "rift-league",
										kind: "placement",
										competition: "rift-league" as never,
										target: "top6",
										status,
										placement: 7,
										grade,
									},
								],
							},
					);
					return apis;
				},
			},
			locale,
		);
		const name = locale === "es-ES" ? "Objetivos" : "Objectives";
		const tile = within(
			within(await screen.findByRole("region", { name })).getByRole("listitem"),
		);
		expect(tile.getByText(word)).toBeTruthy();
		expect(tile.getByText(how)).toBeTruthy();
		expect(
			tile.getByText(/^(Acabar entre los seis primeros|Finish in the top 6)$/),
		).toBeTruthy();
	},
);
