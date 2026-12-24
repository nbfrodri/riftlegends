import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { GuessNote } from "../src/renderer/database/card/notes";
import { Side } from "../src/renderer/database/card/side";
import { cardGroup, cardItem } from "./card-kit";
import { renderInLocale } from "./render-in-locale";

// Beside the wheel of the cards (#2002): what stands out against the average
// and, with something lit on the wheel, its detail in the same place.

afterEach(cleanup);

const against = (key: string, value: number, mean: number, rest = {}) =>
	cardItem(key, value, { mean, meanFigure: String(mean), ...rest });
const GROUPS = [
	cardGroup(
		"lane",
		[
			against("cs", 90, 60, { place: "#1 of 11 Mid", notes: ["A note"] }),
			against("trades", 61, 60),
			against("waves", 60, 60),
			cardItem("unknown", null),
		],
		{ mean: 58, place: "#2 of 11 Mid" },
	),
	cardGroup("map", [
		against("vision", 40, 70, { estimated: "Nobody measures it" }),
		against("macro", 65, 70),
	]),
];
const props = {
	groups: GROUPS,
	against: "LCK Mid average",
	name: "Faker",
	lit: null,
	onLight: () => {},
};
const rows = (heading: string) =>
	within(screen.getByRole("region", { name: heading }))
		.queryAllByRole("listitem")
		.map((item) => item.textContent);

describe("the lists", () => {
	test("say what is above and below the average, the widest first", async () => {
		await renderInLocale(<Side {...props} />);
		expect(rows("Above")).toEqual([
			"Full cs90LCK Mid average: 60",
			"Full trades61LCK Mid average: 60",
		]);
		expect(rows("Below")).toEqual([
			"Full vision40*(Estimated)LCK Mid average: 70",
			"Full macro65LCK Mid average: 70",
		]);
	});

	test("a median has no figure to say, only a mark on the bar", async () => {
		await renderInLocale(
			<Side
				{...props}
				groups={[cardGroup("x", [cardItem("cs", 90, { mean: 50 })])]}
			/>,
		);
		expect(rows("Above")).toEqual(["Full cs90"]);
	});

	test("four of each at most, and a word when there are none", async () => {
		const many = ["a", "b", "c", "d", "e"].map((key) => against(key, 80, 60));
		await renderInLocale(<Side {...props} groups={[cardGroup("x", many)]} />);
		expect(rows("Above")).toHaveLength(4);
		expect(
			within(screen.getByRole("region", { name: "Below" })).getByText(
				"In nothing",
			),
		).toBeTruthy();
	});

	test("a row lights its wedge and the lists stay", async () => {
		const onLight = vi.fn();
		const { rerender } = await renderInLocale(
			<Side {...props} onLight={onLight} />,
		);
		const user = userEvent.setup();
		await user.hover(screen.getByText("Full cs"));
		const lit = { key: "cs", by: "list" };
		expect(onLight).toHaveBeenLastCalledWith(lit);
		await user.unhover(screen.getByText("Full cs"));
		expect(onLight).toHaveBeenLastCalledWith(null);
		rerender(<Side {...props} lit={{ key: "cs", by: "list" }} />);
		expect(rows("Above")).toHaveLength(2);
	});

	test("without anybody to be measured against there are none", async () => {
		await renderInLocale(
			<Side
				{...props}
				against={undefined}
				groups={[cardGroup("x", [cardItem("a", 80)])]}
			/>,
		);
		expect(screen.queryByRole("region", { name: "Above" })).toBeNull();
	});
});

describe("the detail of what the wheel has lit", () => {
	test("what it is, what it does, him against the average and his place", async () => {
		await renderInLocale(<Side {...props} lit={{ key: "cs", by: "wheel" }} />);
		expect(screen.queryByRole("region", { name: "Above" })).toBeNull();
		const detail = within(screen.getByRole("region", { name: "Full cs" }));
		for (const text of [
			"What cs does.",
			"Faker",
			"90",
			"LCK Mid average",
			"60",
			"#1 of 11 Mid",
			"A note",
		])
			expect(detail.getByText(text)).toBeTruthy();
		expect(detail.queryByText(/Estimated/)).toBeNull();
	});

	test("an estimate says why", async () => {
		await renderInLocale(
			<Side {...props} lit={{ key: "vision", by: "wheel" }} />,
		);
		expect(screen.getByText("* Estimated: Nobody measures it.")).toBeTruthy();
	});

	test("something without a percentile keeps its figure and has no bars", async () => {
		await renderInLocale(
			<Side {...props} lit={{ key: "unknown", by: "wheel" }} />,
		);
		const detail = within(screen.getByRole("region", { name: "Full unknown" }));
		expect(detail.getByText("—")).toBeTruthy();
		expect(detail.queryByText("Faker")).toBeNull();
	});

	test("a group: its average, its place and all of its own", async () => {
		await renderInLocale(
			<Side {...props} lit={{ key: "lane", group: true, by: "wheel" }} />,
		);
		const detail = within(screen.getByRole("region", { name: "lane" }));
		expect(detail.getByText("70")).toBeTruthy();
		expect(detail.getByText("58")).toBeTruthy();
		expect(detail.getByText("#2 of 11 Mid")).toBeTruthy();
		expect(detail.getAllByRole("listitem")).toHaveLength(4);
	});
});

describe("the note of the estimates", () => {
	const note = async (groups = GROUPS, brief = false) => {
		const { container } = await renderInLocale(
			<GuessNote groups={groups} brief={brief} />,
			"es-ES",
		);
		return container.textContent;
	};
	const guess = (key: string) => cardItem(key, 50, { estimated: "why" });

	test("nothing without estimates", async () => {
		expect(await note([cardGroup("x", [cardItem("a", 1)])])).toBe("");
	});
	test("names the few that are not, by their short name", async () => {
		expect(
			await note([
				cardGroup("x", [
					guess("a"),
					guess("d"),
					guess("e"),
					cardItem("b", 1),
					cardItem("c", 1),
				]),
			]),
		).toBe("* Estimado, salvo b y c");
	});
	test("counts them when there are many, or in little room", async () => {
		expect(await note()).toBe("* 1 de 6 estimados");
		cleanup();
		expect(
			await note([cardGroup("x", [guess("a"), cardItem("b", 1)])], true),
		).toBe("* 1 de 2 estimados");
	});
	describe("comparing", () => {
		const both = (key: string, own: boolean, other: boolean) =>
			cardItem(key, 50, {
				other: 60,
				otherFigure: "60",
				...(own && { estimated: "why" }),
				...(other && { otherEstimated: "why" }),
			});
		const versus = async (...items: ReturnType<typeof both>[]) => {
			const { container } = await renderInLocale(
				<GuessNote groups={[cardGroup("x", items)]} names={["Faker", "Ana"]} />,
				"es-ES",
			);
			return container.textContent;
		};
		test("the same ones are told once", async () => {
			expect(
				await versus(
					both("a", true, true),
					both("b", true, true),
					both("c", false, false),
				),
			).toBe("* Estimado, salvo c");
		});
		test("different ones, of each", async () => {
			expect(await versus(both("a", true, true), both("b", false, true))).toBe(
				"* Faker: 1 de 2 estimados. Ana: Todo estimado.",
			);
		});
		test("only the other's, with his name", async () => {
			expect(
				await versus(both("a", false, true), both("b", false, false)),
			).toBe("* Ana: 1 de 2 estimados.");
		});
	});
	test("says when all are", async () => {
		expect(await note([cardGroup("x", [guess("a")])])).toBe("* Todo estimado");
	});
});
