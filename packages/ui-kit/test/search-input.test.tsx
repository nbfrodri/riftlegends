import {
	cleanup,
	render as renderUi,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { SearchInput } from "../components/search-input";
import { TooltipProvider } from "../components/tooltip";

afterEach(cleanup);

function Harness({ initial = "" }: { initial?: string }) {
	const [value, setValue] = useState(initial);
	return (
		<TooltipProvider>
			<SearchInput
				value={value}
				onValueChange={setValue}
				aria-label="Search"
				clearLabel="Clear search"
			/>
		</TooltipProvider>
	);
}

test("has no clear button while the field is empty", () => {
	renderUi(<Harness />);
	expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
});

test("typing shows the clear button; pressing it empties the field and refocuses it", async () => {
	const user = userEvent.setup();
	renderUi(<Harness />);
	const input = screen.getByRole("searchbox", { name: "Search" });
	await user.type(input, "ahri");
	const clear = screen.getByRole("button", { name: "Clear search" });
	expect(clear.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
	await user.click(clear);
	expect((input as HTMLInputElement).value).toBe("");
	expect(document.activeElement).toBe(input);
	expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
});

test("the clear button shows its label as a tooltip", async () => {
	const user = userEvent.setup();
	renderUi(<Harness initial="zed" />);
	await user.hover(screen.getByRole("button", { name: "Clear search" }));
	await waitFor(() =>
		expect(
			document.querySelector("[data-slot=tooltip-content]")?.textContent,
		).toBe("Clear search"),
	);
});
