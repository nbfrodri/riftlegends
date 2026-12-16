import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../components/select";

afterEach(cleanup);

const languages = [
	{ value: "es", label: "Español" },
	{ value: "fr", label: "Français" },
	{ value: "en", label: "English" },
];

function LanguageSelect({
	onValueChange,
}: {
	onValueChange?: (value: string | null) => void;
}) {
	return (
		<Select
			items={languages}
			defaultValue="es"
			{...(onValueChange ? { onValueChange } : {})}
		>
			<SelectTrigger aria-label="Language">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{languages.map(({ value, label }) => (
					<SelectItem key={value} value={value} disabled={value === "fr"}>
						{label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

test("shows the label of the current value, not the raw value", () => {
	render(<LanguageSelect />);
	expect(
		screen.getByRole("combobox", { name: "Language" }).textContent,
	).toContain("Español");
});

test("opens from the keyboard and lists every option", async () => {
	const user = userEvent.setup();
	render(<LanguageSelect />);
	await user.tab();
	await user.keyboard("{Enter}");
	const listbox = await screen.findByRole("listbox");
	expect(
		Array.from(listbox.querySelectorAll('[role="option"]'), (option) =>
			option.textContent?.trim(),
		),
	).toEqual(["Español", "Français", "English"]);
	expect(
		screen
			.getByRole("option", { name: "Español" })
			.getAttribute("aria-selected"),
	).toBe("true");
});

test("a disabled option stays discoverable but cannot be chosen", async () => {
	const user = userEvent.setup();
	const onValueChange = vi.fn();
	render(<LanguageSelect onValueChange={onValueChange} />);
	await user.tab();
	await user.keyboard("{Enter}");
	await screen.findByRole("listbox");
	await user.keyboard("{ArrowDown}");
	expect(document.activeElement).toBe(
		screen.getByRole("option", { name: "Français" }),
	);
	await user.keyboard("{Enter}");
	expect(screen.getByRole("listbox")).toBeDefined();
	expect(onValueChange).not.toHaveBeenCalled();
});

test("the selected option uses the high-contrast Caja selection fill", async () => {
	const user = userEvent.setup();
	render(<LanguageSelect />);
	await user.tab();
	await user.keyboard("{Enter}");
	const selected = await screen.findByRole("option", { selected: true });

	expect(selected.classList).toContain("data-selected:bg-action");
	expect(selected.classList).toContain("data-selected:text-on-action");
});

test("arrow navigation moves the visible outline to the highlighted option", async () => {
	const user = userEvent.setup();
	render(<LanguageSelect />);
	await user.tab();
	await user.keyboard("{Enter}");
	await screen.findByRole("listbox");
	await user.keyboard("{ArrowDown}{ArrowDown}");

	const highlighted = screen.getByRole("option", { name: "English" });
	expect(document.activeElement).toBe(highlighted);
	expect(highlighted.hasAttribute("data-highlighted")).toBe(true);
	expect(highlighted.classList).toContain("data-highlighted:outline-2");
	expect(highlighted.classList).toContain("data-highlighted:outline-solid");
	expect(highlighted.classList).toContain("data-highlighted:outline-action");
	expect(
		screen
			.getByRole("option", { name: "Español" })
			.hasAttribute("data-highlighted"),
	).toBe(false);
});

test("commits a keyboard choice and returns focus to the trigger", async () => {
	const user = userEvent.setup();
	const onValueChange = vi.fn();
	render(<LanguageSelect onValueChange={onValueChange} />);
	const trigger = screen.getByRole("combobox", { name: "Language" });
	await user.tab();
	await user.keyboard("{Enter}");
	await screen.findByRole("listbox");
	await user.keyboard("{End}{Enter}");
	await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
	expect(onValueChange).toHaveBeenCalledTimes(1);
	expect(onValueChange.mock.calls[0]?.[0]).toBe("en");
	expect(trigger.textContent).toContain("English");
	expect(trigger).toBe(document.activeElement);
});

test("Escape closes without changing the value", async () => {
	const user = userEvent.setup();
	const onValueChange = vi.fn();
	render(<LanguageSelect onValueChange={onValueChange} />);
	await user.tab();
	await user.keyboard("{Enter}");
	await screen.findByRole("listbox");
	await user.keyboard("{ArrowDown}{Escape}");
	await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
	expect(onValueChange).not.toHaveBeenCalled();
	expect(
		screen.getByRole("combobox", { name: "Language" }).textContent,
	).toContain("Español");
});

test("an open select adds no inline <style>, which the renderer CSP blocks", async () => {
	const user = userEvent.setup();
	render(<LanguageSelect />);
	await user.tab();
	await user.keyboard("{Enter}");
	await screen.findByRole("listbox");
	expect(document.querySelectorAll("style")).toHaveLength(0);
});

test("an option's icon shows in the list and, for the chosen one, in the trigger without changing their names", async () => {
	const user = userEvent.setup();
	const icon = (code: string) => <img src={`${code}.png`} alt={code} />;
	render(
		<Select items={languages} defaultValue="es">
			<SelectTrigger aria-label="Language" icon={icon("es")}>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{languages.map(({ value, label }) => (
					<SelectItem key={value} value={value} icon={icon(value)}>
						{label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>,
	);
	const trigger = screen.getByRole("combobox", { name: "Language" });
	expect(trigger.querySelector('img[src="es.png"]')).not.toBeNull();
	await user.click(trigger);
	const english = await screen.findByRole("option", { name: "English" });
	const image = english.querySelector('img[src="en.png"]');
	expect(image?.closest('[aria-hidden="true"]')).not.toBeNull();
});

test("#1583: an option with a logo is framed on a dark fill without asking; a text-only one stays filled", async () => {
	const user = userEvent.setup();
	render(
		<Select items={languages} defaultValue="es">
			<SelectTrigger aria-label="Language">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value="es" icon={<img src="es.png" alt="" />}>
					Español
				</SelectItem>
				<SelectItem value="en">English</SelectItem>
			</SelectContent>
		</Select>,
	);
	await user.tab();
	await user.keyboard("{Enter}");
	const { classList } = await screen.findByRole("option", { selected: true });
	expect(classList).toContain("data-selected:border-action");
	expect(classList).toContain("data-selected:text-action");
	expect(classList).not.toContain("data-selected:bg-action");
	expect(classList).toContain("data-highlighted:outline-text");
	const plain = screen.getByRole("option", { name: "English" });
	expect(plain.classList).toContain("data-selected:bg-action");
});

// A modal <dialog> sits in the top layer: a list portalled to the body would
// open behind it, as the season of the player card did (plan 42, E7).
test("inside a modal dialog, the list opens inside that dialog", async () => {
	const user = userEvent.setup();
	render(
		<dialog aria-label="Card">
			<LanguageSelect />
		</dialog>,
	);
	const dialog = document.querySelector("dialog") as HTMLDialogElement;
	dialog.showModal();
	await user.click(screen.getByRole("combobox", { name: "Language" }));
	const list = await screen.findByRole("listbox");
	expect(dialog.contains(list)).toBe(true);
});
