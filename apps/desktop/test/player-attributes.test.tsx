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
