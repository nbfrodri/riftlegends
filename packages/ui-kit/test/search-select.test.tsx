import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import {
	SearchSelect,
	type SearchSelectGroup,
} from "../components/search-select";
import { contrast } from "./colour-vision";

afterEach(cleanup);

const groups: SearchSelectGroup[] = [
	{
		label: "LCK",
		items: [
			{ value: "geng", label: "Gen.G", detail: "Seed 1" },
			{ value: "t1", label: "T1", detail: "Seed 2" },
		],
	},
	{
		label: "LEC",
		items: [{ value: "g2", label: "G2 Esports", detail: "Seed 3" }],
	},
];

/** The same teams, each with a logo. */
const logoGroups: SearchSelectGroup[] = groups.map((group) => ({
	...group,
	items: group.items.map((item) => ({
		...item,
		icon: <img src={`${item.value}.png`} alt="" />,
	})),
}));

function Picker(props: {
	onChange?: (value: string) => void;
	/** Items carry a logo (#1583). */
	logos?: boolean;
}) {
	const [value, setValue] = useState("geng");
	return (
		<SearchSelect
			label="My team"
			searchLabel="Search team"
			empty="No team found"
			groups={props.logos ? logoGroups : groups}
			value={value}
			onChange={(next) => {
				setValue(next);
				props.onChange?.(next);
			}}
		/>
	);
}

test("shows the label of the selected item", () => {
	render(<Picker />);
	expect(
		screen.getByRole("combobox", { name: "My team" }).textContent,
	).toContain("Gen.G");
});

test("lists the items under their group headings", async () => {
	const user = userEvent.setup();
	render(<Picker />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const lck = await screen.findByRole("group", { name: "LCK" });
	expect(
		within(lck)
			.getAllByRole("option")
			.map((o) => o.textContent),
	).toEqual(["Gen.GSeed 1", "T1Seed 2"]);
	expect(
		within(screen.getByRole("group", { name: "LEC" })).getAllByRole("option"),
	).toHaveLength(1);
});

test("the selected search result uses the high-contrast Caja selection fill", async () => {
	const user = userEvent.setup();
	render(<Picker />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const selected = await screen.findByRole("option", { selected: true });

	expect(selected.classList).toContain("data-selected:bg-action");
	expect(selected.classList).toContain("data-selected:text-on-action");
	// The detail too, even when it has its own colour (a rating in #858).
	expect(selected.classList).toContain("data-selected:**:text-on-action");
});

test("#1583: a text-only list stays filled, not framed", async () => {
	const user = userEvent.setup();
	render(<Picker />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const { classList } = await screen.findByRole("option", { selected: true });
	expect(classList).not.toContain("data-selected:border-action");
	expect(classList).toContain("data-selected:bg-action");
});

test("filters by typing and selects with the keyboard", async () => {
	const user = userEvent.setup();
	const onChange = vi.fn();
	render(<Picker onChange={onChange} />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	await user.type(
		await screen.findByRole("combobox", { name: "Search team" }),
		"g2",
	);
	expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
		"G2 EsportsSeed 3",
	]);
	expect(screen.queryByRole("group", { name: "LCK" })).toBeNull();
	await user.keyboard("{ArrowDown}{Enter}");
	expect(onChange).toHaveBeenCalledWith("g2");
	expect(
		screen.getByRole("combobox", { name: "My team" }).textContent,
	).toContain("G2 Esports");
});

test("says so when nothing matches", async () => {
	const user = userEvent.setup();
	render(<Picker />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	await user.type(
		await screen.findByRole("combobox", { name: "Search team" }),
		"zzz",
	);
	expect(screen.getByText("No team found")).toBeTruthy();
});

test("leaves out the heading of a group without a label", async () => {
	const user = userEvent.setup();
	render(
		<SearchSelect
			label="Club"
			searchLabel="Search"
			empty="None"
			groups={[{ items: [{ value: "a", label: "Alpha" }] }]}
			value="a"
			onChange={() => undefined}
		/>,
	);
	await user.click(screen.getByRole("combobox", { name: "Club" }));
	expect(await screen.findByRole("option", { name: "Alpha" })).toBeTruthy();
	expect(screen.getByRole("group").getAttribute("aria-labelledby")).toBeNull();
});

test("an item's icon shows in the list and, for the chosen one, in the trigger without changing their names", async () => {
	const user = userEvent.setup();
	const icon = (id: string) => <img src={`${id}.png`} alt={id} />;
	render(
		<SearchSelect
			label="Club"
			searchLabel="Search"
			empty="None"
			groups={[
				{
					items: [
						{ value: "t1", label: "T1", icon: icon("t1") },
						{ value: "g2", label: "G2 Esports", icon: icon("g2") },
					],
				},
			]}
			value="t1"
			onChange={() => undefined}
		/>,
	);
	const trigger = screen.getByRole("combobox", { name: "Club" });
	expect(trigger.querySelector('img[src="t1.png"]')).not.toBeNull();
	expect(trigger.querySelector('img[src="g2.png"]')).toBeNull();
	await user.click(trigger);
	const g2 = await screen.findByRole("option", { name: "G2 Esports" });
	expect(
		g2.querySelector('img[src="g2.png"]')?.closest('[aria-hidden="true"]'),
	).not.toBeNull();
});

// A modal <dialog> sits in the top layer: a list portalled to the body would
// open behind it (#858).
test("inside a modal dialog, the list opens inside that dialog", async () => {
	const user = userEvent.setup();
	// Like the player card: the dialog opens after its content mounts.
	render(
		<dialog aria-label="Card">
			<Picker />
		</dialog>,
	);
	const dialog = document.querySelector("dialog") as HTMLDialogElement;
	dialog.showModal();
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const list = await screen.findByRole("listbox");
	expect(dialog.contains(list)).toBe(true);
});

// #858: before typing, the list can offer a few suggestions; typing searches
// every item.
test("shows the suggestions until the search has text, then searches every item", async () => {
	const user = userEvent.setup();
	const onChange = vi.fn();
	render(
		<SearchSelect
			label="Rival"
			searchLabel="Search team"
			empty="No team found"
			suggestions={[
				{ items: [{ value: "", label: "No one" }] },
				{
					label: "Close in level",
					items: [{ value: "g2", label: "G2 Esports" }],
				},
			]}
			groups={groups}
			value=""
			onChange={onChange}
		/>,
	);
	const trigger = screen.getByRole("combobox", { name: "Rival" });
	expect(trigger.textContent).toContain("No one");
	await user.click(trigger);
	await screen.findByRole("group", { name: "Close in level" });
	expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
		"No one",
		"G2 Esports",
	]);
	await user.type(screen.getByRole("combobox", { name: "Search team" }), "t1");
	expect(screen.queryByRole("group", { name: "Close in level" })).toBeNull();
	expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
		"T1Seed 2",
	]);
	await user.keyboard("{ArrowDown}{Enter}");
	expect(onChange).toHaveBeenCalledWith("t1");
});

test("#1008, #1583: an item with a logo is framed without asking, keeping the item dark, framed and in the action colour", async () => {
	const user = userEvent.setup();
	render(<Picker logos />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const selected = await screen.findByRole("option", { selected: true });

	// A full border, never one side (#871), and a logo keeps its colours.
	expect(selected.classList).toContain("data-selected:border-action");
	expect(selected.classList).toContain("data-selected:text-action");
	expect(selected.classList).not.toContain("data-selected:bg-action");
});

const tokensCss = () =>
	readFileSync(
		join(dirname(fileURLToPath(import.meta.url)), "../tokens.css"),
		"utf8",
	);

const tokens = Object.fromEntries(
	Array.from(
		tokensCss().matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/g),
		([, name, value]) => [name, value],
	),
) as Record<string, string>;

/** The colour token a state utility such as `data-selected:bg-canvas` names. */
function token(classes: DOMTokenList, variant: string, utility: "bg" | "text") {
	const found = Array.from(classes).find((name) =>
		name.startsWith(`${variant}:${utility}-`),
	);
	const value = tokens[found?.slice(`${variant}:${utility}-`.length) ?? ""];
	if (!value) throw new Error(`no ${variant}:${utility}- token in the classes`);
	return value;
}

test("#1494: the outlined selection reads at AA on its own fill and on the hovered fill", async () => {
	const user = userEvent.setup();
	render(<Picker logos />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const { classList } = await screen.findByRole("option", { selected: true });

	const text = token(classList, "data-selected", "text");
	// Selected alone, and selected under the pointer (the hovered fill wins).
	expect(
		contrast(text, token(classList, "data-selected", "bg")),
	).toBeGreaterThanOrEqual(4.5);
	expect(
		contrast(text, token(classList, "data-highlighted", "bg")),
	).toBeGreaterThanOrEqual(4.5);
});

test("#1494: the hovered option and the selected one are framed differently", async () => {
	const user = userEvent.setup();
	render(<Picker logos />);
	await user.click(screen.getByRole("combobox", { name: "My team" }));
	const { classList } = await screen.findByRole("option", { selected: true });

	// Hover and focus: a text-colour ring. Selected: the action border.
	expect(classList).toContain("data-highlighted:outline-text");
	expect(classList).not.toContain("data-highlighted:outline-action");
	expect(classList).toContain("data-selected:border-action");
});

test("#1494: an invalid trigger is marked for assistive technology", () => {
	render(
		<SearchSelect
			label="My team"
			searchLabel="Search team"
			empty="No team found"
			groups={groups}
			value="geng"
			onChange={() => {}}
			invalid
		/>,
	);
	const trigger = screen.getByRole("combobox", { name: "My team" });
	expect(trigger.getAttribute("aria-invalid")).toBe("true");
	expect(trigger.classList).toContain("aria-invalid:border-bad");
});
