import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { CardGroup } from "../src/renderer/database/card/card-groups";
import type { Lit } from "../src/renderer/database/card/lit";
import { Wheel } from "../src/renderer/database/card/wheel";
import { cardGroup, cardItem } from "./card-kit";
import { renderInLocale } from "./render-in-locale";

// The wheel of the cards (#2002): what lights up with the mouse and with the
// keyboard, and what the screen reader hears.

let listening = new AbortController();
afterEach(() => {
	cleanup();
	listening.abort();
	listening = new AbortController();
});

const GROUPS = [
	cardGroup("lane", [cardItem("cs", 80), cardItem("trades", 40)]),
	cardGroup("map", [
		cardItem("vision", 65, {
			estimated: "Nobody measures it",
			mean: 60,
			meanFigure: "60",
			place: "#3 of 11 Mid",
		}),
		cardItem("macro", null),
	]),
];
const RIVAL = GROUPS.map((group) => ({
	...group,
	otherAverage: 55,
	items: group.items.map((item) => ({
		...item,
		other: 50,
		otherFigure: "50",
		...(item.key === "cs" && { otherEstimated: "Nobody measures it" }),
	})),
}));

function Harness({
	groups,
	mode = "named",
}: {
	groups: readonly CardGroup[];
	mode?: "plain" | "named" | "versus";
}) {
	const [lit, setLit] = useState<Lit | null>(null);
	return (
		<>
			<Wheel
				groups={groups}
				mode={mode}
				floor={40}
				label="Attributes"
				reading="Profile: Faker"
				against="LCK Mid average"
				names={mode === "versus" ? ["Faker", "Chovy"] : ["Faker"]}
				hub={<span>idle</span>}
				lit={lit}
				onLight={setLit}
			/>
			<output>{lit ? `${lit.by} ${lit.key}` : "nothing"}</output>
		</>
	);
}

async function show(
	groups: readonly CardGroup[] = GROUPS,
	mode?: "plain" | "named" | "versus",
) {
	const onEscape = vi.fn();
	const { container } = await renderInLocale(
		<Harness groups={groups} {...(mode && { mode })} />,
	);
	// Where the card listens.
	document.body.addEventListener(
		"keydown",
		({ key }) => {
			if (key === "Escape") onEscape();
		},
		{ signal: listening.signal },
	);
	const find = (slot: string, key: string) =>
		container.querySelector(`[data-${slot}="${key}"]`) as Element;
	const lights = (slot: string) =>
		[...container.querySelectorAll(`[data-${slot}][data-lit]`)].map((el) =>
			el.getAttribute(`data-${slot}`),
		);
	const dims = (slot: string) =>
		[...container.querySelectorAll(`[data-${slot}][data-dim]`)].map((el) =>
			el.getAttribute(`data-${slot}`),
		);
	const hub = () => container.querySelector('[data-slot="hub"]')?.textContent;
	return {
		user: userEvent.setup(),
		container,
		find,
		lights,
		dims,
		hub,
		onEscape,
	};
}

describe("with the mouse", () => {
	test("opening under a stationary pointer leaves the wheel idle", async () => {
		const { find, hub } = await show();
		const wedge = find("wedge", "vision");
		fireEvent.pointerOver(wedge);
		expect(hub()).toBe("idle");
		fireEvent.pointerMove(wedge, { clientX: 12 });
		expect(hub()).toBe("65*");
	});

	test("a wedge lights up with its name, the rest dims and the hub shows its figure", async () => {
		const { user, find, lights, dims, hub } = await show();
		expect(hub()).toBe("idle");
		expect(dims("wedge")).toEqual([]);
		await user.hover(find("wedge", "vision"));
		expect(lights("wedge")).toEqual(["vision"]);
		expect(lights("name")).toEqual(["vision"]);
		expect(dims("wedge")).toEqual(["cs", "trades", "macro"]);
		expect(hub()).toBe("65*");
	});

	test("nothing pops up over the wheel", async () => {
		const { container } = await show();
		expect(container.querySelector("[data-tooltip]")).toBeNull();
	});

	test("it goes from one to the next and off on leaving", async () => {
		const { user, find, hub, lights } = await show();
		await user.hover(find("wedge", "cs"));
		await user.hover(find("wedge", "trades"));
		expect(lights("wedge")).toEqual(["trades"]);
		await user.hover(screen.getByRole("status"));
		expect(hub()).toBe("idle");
	});

	test("a group of the ring lights all of its own", async () => {
		const { user, find, hub, lights } = await show();
		await user.hover(find("group", "lane"));
		expect(lights("wedge")).toEqual(["cs", "trades"]);
		expect(lights("group")).toEqual(["lane"]);
		expect(hub()).toBe("70");
	});

	test("comparing, the hub shows both figures", async () => {
		const { user, find, hub } = await show(RIVAL, "versus");
		await user.hover(find("wedge", "cs"));
		// Only the rival's is an estimate.
		expect(hub()).toBe("8050*");
		await user.hover(find("wedge", "vision"));
		expect(hub()).toBe("65*50");
		await user.hover(find("group", "lane"));
		expect(hub()).toBe("7055");
	});

	test("without names around, the group of the wedge lights instead", async () => {
		const { user, find, lights } = await show(GROUPS, "plain");
		await user.hover(find("wedge", "cs"));
		expect(lights("group")).toEqual(["lane"]);
	});
});

describe("with the keyboard", () => {
	const wheel = () => screen.getByRole("slider", { name: "Attributes" });

	test("it is one stop, and the arrows go round", async () => {
		const { user, lights } = await show();
		await user.tab();
		expect(document.activeElement).toBe(wheel());
		expect(lights("wedge")).toEqual(["cs"]);
		await user.keyboard("{ArrowRight}");
		expect(lights("wedge")).toEqual(["trades"]);
		await user.keyboard("{ArrowLeft}{ArrowLeft}");
		expect(lights("wedge")).toEqual(["macro"]);
		await user.keyboard("{ArrowDown}");
		expect(lights("wedge")).toEqual(["cs"]);
		await user.keyboard("{End}");
		expect(lights("wedge")).toEqual(["macro"]);
		await user.keyboard("{Home}");
		expect(lights("wedge")).toEqual(["cs"]);
		await user.tab();
		expect(lights("wedge")).toEqual([]);
	});

	test("the place is kept after the mouse, Escape and leaving it", async () => {
		const { user, find, lights } = await show();
		await user.tab();
		await user.keyboard("{ArrowRight}");
		await user.hover(find("wedge", "macro"));
		await user.hover(screen.getByRole("status"));
		expect(lights("wedge")).toEqual([]);
		await user.keyboard("{ArrowRight}");
		expect(lights("wedge")).toEqual(["vision"]);
		await user.keyboard("{Escape}{ArrowRight}");
		expect(lights("wedge")).toEqual(["macro"]);
		await user.tab();
		await user.tab({ shift: true });
		expect(lights("wedge")).toEqual(["macro"]);
	});

	test("Escape puts it out, and only the next one is for the card", async () => {
		const { user, lights, onEscape } = await show();
		await user.tab();
		await user.keyboard("{Escape}");
		expect(lights("wedge")).toEqual([]);
		expect(onEscape).not.toHaveBeenCalled();
		await user.keyboard("{Escape}");
		expect(onEscape).toHaveBeenCalledOnce();
	});

	test("the screen reader hears name, figure and detail", async () => {
		const { user } = await show();
		await user.tab();
		await user.keyboard("{ArrowRight}{ArrowRight}");
		expect(wheel().getAttribute("aria-valuetext")).toBe(
			"Full vision: 65. What vision does. LCK Mid average: 60. #3 of 11 Mid. Estimated: Nobody measures it.",
		);
	});

	test("comparing, it hears whose each figure is", async () => {
		const { user } = await show(RIVAL, "versus");
		await user.tab();
		expect(wheel().getAttribute("aria-valuetext")).toMatch(
			/^Full cs\. Faker: 80\. Chovy: 50 \(estimated\)\..* Estimated: Nobody measures it\.$/,
		);
	});
});

test("all of it can be read without moving along the wheel", async () => {
	await show();
	const list = screen.getByRole("list", { name: "Profile: Faker" });
	expect(
		within(list)
			.getAllByRole("listitem")
			.map((item) => item.textContent),
	).toEqual([
		"lane 70: Full cs 80, Full trades 40",
		"map 70: Full vision 65 (estimated), Full macro —",
	]);
});

test("comparing, each figure says whether it is an estimate", async () => {
	await show(RIVAL, "versus");
	expect(
		within(screen.getByRole("list", { name: "Profile: Faker" }))
			.getAllByRole("listitem")
			.map((item) => item.textContent),
	).toEqual([
		"lane 70 / 55: Full cs 80 / 50 (estimated), Full trades 40 / 50",
		"map 70 / 55: Full vision 65 (estimated) / 50, Full macro — / 50",
	]);
});

test("comparing, only the widest gaps have a name", async () => {
	const { container } = await show(RIVAL, "versus");
	const names = [...container.querySelectorAll("[data-name]")];
	expect(names.map((name) => name.getAttribute("data-name")).sort()).toEqual([
		"cs",
		"trades",
		"vision",
	]);
});
