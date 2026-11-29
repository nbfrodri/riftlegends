import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Tab, Tabs, TabsList, TabsPanel } from "../components/tabs";

afterEach(cleanup);

const tabs = ["general", "sound", "credits"] as const;

function Example({
	initial = "general",
	onChange = () => {},
}: {
	initial?: string;
	onChange?: (value: string) => void;
}) {
	const [value, setValue] = useState(initial);
	return (
		<Tabs
			value={value}
			onValueChange={(next) => {
				setValue(next);
				onChange(next);
			}}
		>
			<TabsList label="Sections">
				{tabs.map((tab) => (
					<Tab key={tab} value={tab}>
						{tab.toUpperCase()}
					</Tab>
				))}
			</TabsList>
			{tabs.map((tab) => (
				<TabsPanel key={tab} value={tab}>
					Panel {tab}
				</TabsPanel>
			))}
		</Tabs>
	);
}

test("P4: a named tablist whose selected tab controls the visible tabpanel", () => {
	render(<Example initial="sound" />);
	expect(screen.getByRole("tablist", { name: "Sections" })).toBeTruthy();
	const sound = screen.getByRole("tab", { name: "SOUND" });
	expect(sound.getAttribute("aria-selected")).toBe("true");
	expect(
		screen.getByRole("tab", { name: "GENERAL" }).getAttribute("aria-selected"),
	).toBe("false");
	const panel = screen.getByRole("tabpanel");
	expect(panel.textContent).toBe("Panel sound");
	expect(sound.getAttribute("aria-controls")).toBe(panel.id);
	expect(panel.getAttribute("aria-labelledby")).toBe(sound.id);
});

test("P4: one tab stop; arrows, Home and End move and select, looping at the ends", async () => {
	const onChange = vi.fn();
	const user = userEvent.setup();
	render(<Example onChange={onChange} />);
	const [general, sound, credits] = screen.getAllByRole("tab") as [
		HTMLElement,
		HTMLElement,
		HTMLElement,
	];
	expect(general.tabIndex).toBe(0);
	expect(sound.tabIndex).toBe(-1);
	expect(credits.tabIndex).toBe(-1);

	await user.tab();
	expect(document.activeElement).toBe(general);
	await user.keyboard("{ArrowRight}");
	expect(document.activeElement).toBe(sound);
	expect(onChange).toHaveBeenLastCalledWith("sound");
	expect(screen.getByRole("tabpanel").textContent).toBe("Panel sound");

	await user.keyboard("{End}");
	expect(document.activeElement).toBe(credits);
	expect(onChange).toHaveBeenLastCalledWith("credits");
	await user.keyboard("{ArrowRight}");
	expect(document.activeElement).toBe(general);
	expect(onChange).toHaveBeenLastCalledWith("general");
	await user.keyboard("{ArrowLeft}");
	expect(document.activeElement).toBe(credits);
	await user.keyboard("{Home}");
	expect(document.activeElement).toBe(general);

	await user.tab();
	expect(document.activeElement?.getAttribute("role")).not.toBe("tab");
});

test("a click selects a tab", async () => {
	const onChange = vi.fn();
	const user = userEvent.setup();
	render(<Example onChange={onChange} />);
	await user.click(screen.getByRole("tab", { name: "CREDITS" }));
	expect(onChange).toHaveBeenLastCalledWith("credits");
	expect(screen.getByRole("tabpanel").textContent).toBe("Panel credits");
});

test("P5: the selected tab is filled with a full border, never a bottom line or a badge", () => {
	render(<Example />);
	const selected = screen.getByRole("tab", { name: "GENERAL" });
	const classes = selected.className.split(/\s+/);
	expect(classes).toContain("data-active:bg-panel");
	expect(classes).toContain("border");
	expect(classes).toContain("data-active:border-line");
	expect(selected.className).not.toMatch(/border-b|underline|shadow-\[inset/);
	expect(selected.children).toHaveLength(0);
	expect(classes).toContain("press");
});
