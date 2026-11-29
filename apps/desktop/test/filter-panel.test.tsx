import type { Role } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
	FilterPanel,
	PresetGroup,
	RoleGroup,
} from "../src/renderer/filter-panel";
import { renderInLocale } from "./render-in-locale";

// #662: the side panel shared by the Market and the Database.

afterEach(cleanup);

describe("FilterPanel", () => {
	test("is a region named by its heading, with the sections and Clear filters", async () => {
		await renderInLocale(
			<FilterPanel clearDisabled={false} onClear={() => {}}>
				<p>Section</p>
			</FilterPanel>,
		);
		const panel = screen.getByRole("complementary", { name: "Filters" });
		expect(
			within(panel).getByRole("heading", { level: 2, name: "Filters" }),
		).toBeTruthy();
		expect(within(panel).getByText("Section")).toBeTruthy();
	});

	test("Clear filters calls onClear, and is disabled with no filter in use", async () => {
		const onClear = vi.fn();
		const { rerender } = await renderInLocale(
			<FilterPanel clearDisabled={false} onClear={onClear}>
				{null}
			</FilterPanel>,
		);
		await userEvent.click(
			screen.getByRole("button", { name: "Clear filters" }),
		);
		expect(onClear).toHaveBeenCalledOnce();
		rerender(
			<FilterPanel clearDisabled onClear={onClear}>
				{null}
			</FilterPanel>,
		);
		expect(
			screen.getByRole<HTMLButtonElement>("button", { name: "Clear filters" })
				.disabled,
		).toBe(true);
	});
});

describe("PresetGroup", () => {
	const presets = ["top", "young"] as const;

	test("shows each preset as a toggle that says whether it is on", async () => {
		await renderInLocale(
			<PresetGroup
				presets={presets}
				label={(preset) => `Label ${preset}`}
				hint={(preset) => `Hint ${preset}`}
				isOn={(preset) => preset === "young"}
				onToggle={() => {}}
			/>,
		);
		const group = screen.getByRole("group", { name: "Quick filters" });
		const buttons = within(group).getAllByRole("button");
		expect(buttons.map((button) => button.textContent)).toEqual([
			"Label top",
			"Label young",
		]);
		expect(
			buttons.map((button) => button.getAttribute("aria-pressed")),
		).toEqual(["false", "true"]);
	});

	test("a click toggles that preset", async () => {
		const onToggle = vi.fn();
		await renderInLocale(
			<PresetGroup
				presets={presets}
				label={(preset) => `Label ${preset}`}
				hint={(preset) => `Hint ${preset}`}
				isOn={() => false}
				onToggle={onToggle}
			/>,
		);
		await userEvent.click(screen.getByRole("button", { name: "Label young" }));
		expect(onToggle).toHaveBeenCalledWith("young");
	});
});

describe("RoleGroup", () => {
	const renderRoles = (roles: readonly Role[], onChange = vi.fn()) =>
		renderInLocale(<RoleGroup roles={roles} onChange={onChange} />).then(
			() => onChange,
		);

	test("has one toggle per role, pressed for the chosen ones", async () => {
		await renderRoles(["mid"]);
		const group = screen.getByRole("group", { name: "Role" });
		const pressed = within(group)
			.getAllByRole("button")
			.map((button) => [
				button.getAttribute("aria-label"),
				button.getAttribute("aria-pressed"),
			]);
		expect(pressed).toEqual([
			["Top", "false"],
			["Jungle", "false"],
			["Mid", "true"],
			["ADC", "false"],
			["Support", "false"],
		]);
		expect(screen.getByText("Role")).toBeTruthy();
	});

	test("a click adds a role after the chosen ones", async () => {
		const onChange = await renderRoles(["mid"]);
		await userEvent.click(screen.getByRole("button", { name: "Top" }));
		expect(onChange).toHaveBeenCalledWith(["mid", "top"]);
	});

	test("a click on a chosen role removes it", async () => {
		const onChange = await renderRoles(["mid", "top"]);
		await userEvent.click(screen.getByRole("button", { name: "Mid" }));
		expect(onChange).toHaveBeenCalledWith(["top"]);
	});
});
