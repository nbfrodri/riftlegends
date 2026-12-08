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

const attributes = (
	value: number,
	rest: Partial<Record<PlayerAttribute, number>> = {},
) => ({
	...(Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, value]),
	) as Record<PlayerAttribute, number>),
	...rest,
});

const marks = () =>
	[...document.querySelectorAll<HTMLElement>('[data-slot="average-mark"]')].map(
		(mark) => mark.style.left,
	);

describe("a role average on the attribute bars (#865)", () => {
	test("marks each bar at the average, with no signs or differences", async () => {
		await renderInLocale(
			<PlayerAttributes
				attributes={attributes(90)}
				role={mid}
				size="dialog"
				average={{
					name: "LCK average",
					attributes: attributes(70, { lanes: 82 }),
				}}
			/>,
		);
		expect(marks()).toEqual(
			PLAYER_ATTRIBUTES.map((key) => (key === "lanes" ? "82%" : "70%")),
		);
		expect(document.body.textContent).not.toMatch(/[+−]\d/);
	});

	test("reads the average of each attribute after its value", async () => {
		await renderInLocale(
			<PlayerAttributes
				attributes={attributes(90)}
				role={mid}
				average={{
					name: "LCK average",
					attributes: attributes(70, { lanes: 82 }),
				}}
			/>,
		);
		const lanes = screen.getByText("Laning").nextElementSibling;
		expect(lanes?.textContent).toBe("90 High LCK average: 82");
	});

	test("shows the exact number in the mark's tooltip", async () => {
		await renderInLocale(
			<PlayerAttributes
				attributes={attributes(90)}
				role={mid}
				average={{
					name: "World average",
					attributes: attributes(70, { lanes: 82 }),
				}}
			/>,
		);
		const mark = document.querySelector<HTMLElement>(
			'[data-slot="average-mark"]',
		);
		if (!mark) throw new Error("expected a mark");
		await userEvent.setup().hover(mark);
		expect((await screen.findByRole("tooltip")).textContent).toBe(
			"World average: 82",
		);
	});

	test("draws no marks without an average", async () => {
		await renderInLocale(
			<PlayerAttributes attributes={attributes(90)} role={mid} />,
		);
		expect(marks()).toEqual([]);
	});
});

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
