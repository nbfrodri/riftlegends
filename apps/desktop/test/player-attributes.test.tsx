import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test } from "vitest";
import { PlayerAttributes } from "../src/renderer/draft/board/player-card";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const mid = "mid" as const;

const attributes = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

/** The attribute name cell whose full (screen reader) name is `full`. */
const nameCell = (full: string) => {
	const cell = screen
		.getAllByRole("term")
		.find((term) => term.querySelector(".sr-only")?.textContent === full);
	if (!cell) throw new Error(`no attribute named ${full}`);
	return cell;
};

describe("one-line attribute names (#1039)", () => {
	const longNames = {
		"en-US": [
			["Wave management", "Waves"],
			["Lane pressure", "Pressure"],
			["Objective control", "Objectives"],
			["Mental resilience", "Resilience"],
		],
		"es-ES": [
			["Gestión de oleadas", "Oleadas"],
			["Presión de línea", "Presión"],
			["Control de objetivos", "Objetivos"],
			["Resistencia mental", "Resiliencia"],
			["Liderazgo en partida", "Liderazgo"],
			["Ética de trabajo", "Ética"],
			["Trabajo en equipo", "Cooperación"],
			["Posicionamiento", "Posición"],
		],
	} as const;

	for (const [locale, names] of Object.entries(longNames)) {
		test(`shows a short label and keeps the full name accessible (${locale})`, async () => {
			await renderInLocale(
				<PlayerAttributes attributes={attributes(70)} role={mid} />,
				locale,
			);
			for (const [full, short] of names) {
				const term = nameCell(full);
				expect(term.querySelector("[aria-hidden]")?.textContent).toBe(short);
				expect(term.className).toContain("whitespace-nowrap");
			}
		});
	}

	test("the tooltip of a short label starts with the full name", async () => {
		await renderInLocale(
			<PlayerAttributes attributes={attributes(70)} role={mid} />,
		);
		await userEvent.setup().hover(nameCell("Wave management"));
		expect((await screen.findByRole("tooltip")).textContent).toMatch(
			/^Wave management/,
		);
	});
});
