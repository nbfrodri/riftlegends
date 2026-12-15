import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { SegmentedControl } from "../components/segmented-control";

afterEach(cleanup);

const options = [
	{ value: "bo1", label: "Bo1" },
	{ value: "bo3", label: "Bo3" },
	{ value: "bo5", label: "Bo5" },
];

test("is a radio group named by its label, with the current value checked", () => {
	render(
		<SegmentedControl
			label="Format"
			options={options}
			value="bo3"
			onChange={() => {}}
		/>,
	);
	expect(screen.getByRole("radiogroup", { name: "Format" })).toBeTruthy();
	expect(
		(screen.getByRole("radio", { name: "Bo3" }) as HTMLInputElement).checked,
	).toBe(true);
	expect(
		(screen.getByRole("radio", { name: "Bo1" }) as HTMLInputElement).checked,
	).toBe(false);
});

test("changes the value by click and with the arrow keys", async () => {
	const onChange = vi.fn();
	const user = userEvent.setup();
	render(
		<SegmentedControl
			label="Format"
			options={options}
			value="bo3"
			onChange={onChange}
		/>,
	);
	await user.click(screen.getByRole("radio", { name: "Bo5" }));
	expect(onChange).toHaveBeenLastCalledWith("bo5");
	await user.click(screen.getByRole("radio", { name: "Bo3" }));
	await user.keyboard("{ArrowLeft}");
	expect(onChange).toHaveBeenLastCalledWith("bo1");
});

test("a disabled option cannot be chosen", async () => {
	const user = userEvent.setup();
	const onChange = vi.fn();
	render(
		<SegmentedControl
			label="Format"
			options={[
				...options.slice(0, 2),
				{ value: "bo5", label: "Bo5", disabled: true },
			]}
			value="bo3"
			onChange={onChange}
		/>,
	);
	const bo5 = screen.getByRole("radio", { name: "Bo5" }) as HTMLInputElement;
	expect(bo5.disabled).toBe(true);
	await user.click(bo5);
	expect(onChange).not.toHaveBeenCalled();
});

test("#376: the checked option is filled in the action colour, with no line under it", () => {
	render(
		<SegmentedControl
			label="Format"
			options={options}
			value="bo3"
			onChange={() => {}}
		/>,
	);
	const face = (name: string) =>
		screen.getByRole("radio", { name }).nextElementSibling?.className ?? "";
	expect(face("Bo3")).toMatch(/\bpeer-checked:bg-action\b/);
	expect(face("Bo3")).toMatch(/\bpeer-checked:text-on-action\b/);
	expect(face("Bo3")).toMatch(/\bpeer-checked:border-action\b/);
	expect(face("Bo3")).not.toMatch(/shadow-\[inset_0_-|underline|border-b/);
});

test("#376: enabled options show a press; a disabled one does not", () => {
	render(
		<SegmentedControl
			label="Format"
			options={[
				...options.slice(0, 2),
				{ value: "bo5", label: "Bo5", disabled: true },
			]}
			value="bo3"
			onChange={() => {}}
		/>,
	);
	const label = (name: string) =>
		screen.getByRole("radio", { name }).closest("label")?.className ?? "";
	expect(label("Bo1")).toMatch(/(^|\s)press(\s|$)/);
	expect(label("Bo5")).not.toMatch(/(^|\s)press(\s|$)/);
});

test("an option's description describes its radio and keeps its name", () => {
	render(
		<SegmentedControl
			label="Scale"
			options={[
				{ value: "100", label: "100%" },
				{
					value: "125",
					label: "125%",
					disabled: true,
					description: "Does not fit this screen",
				},
			]}
			value="100"
			onChange={() => {}}
		/>,
	);
	const radio = screen.getByRole("radio", { name: "125%" });
	const describedBy = radio.getAttribute("aria-describedby") ?? "";
	expect(document.getElementById(describedBy)?.textContent).toBe(
		"Does not fit this screen",
	);
	expect(
		screen
			.getByRole("radio", { name: "100%" })
			.hasAttribute("aria-describedby"),
	).toBe(false);
});

test("#1008, #1583: segments with a logo frame the checked option on a dark fill without asking", () => {
	render(
		<SegmentedControl
			label="Format"
			options={options.map((option) => ({
				...option,
				icon: <img src={`${option.value}.png`} alt="" />,
			}))}
			value="bo3"
			onChange={() => {}}
		/>,
	);
	for (const name of ["Bo1", "Bo3", "Bo5"]) {
		const segment = screen.getByRole("radio", { name }).nextElementSibling;
		expect(segment?.classList).toContain("peer-checked:border-action");
		expect(segment?.classList).toContain("peer-checked:text-action");
		expect(segment?.classList).not.toContain("peer-checked:bg-action");
		// Each segment keeps its four borders, so the checked one is fully framed.
		expect(segment?.classList).not.toContain("border-l-0");
	}
});

test("#1583: text-only segments stay filled", () => {
	render(
		<SegmentedControl
			label="Format"
			options={options}
			value="bo3"
			onChange={() => {}}
		/>,
	);
	const segment = screen.getByRole("radio", { name: "Bo3" }).nextElementSibling;
	expect(segment?.classList).toContain("peer-checked:bg-action");
	expect(segment?.classList).not.toContain("peer-checked:text-action");
});
