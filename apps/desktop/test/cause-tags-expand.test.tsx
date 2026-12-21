import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
// Seven causes: three get a tag and four are «and 4 more».
const dragon = {
	type: "match.event",
	game: 1,
	minute: 12,
	second: 0,
	kind: "dragon",
	side: "blue",
	zone: "dragon-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [
		{ key: "numbers", points: 40 },
		{ key: "teamfight", points: 12 },
		{ key: "structures", points: -8 },
		{ key: "vision", points: 5 },
		{ key: "gold", points: -3 },
		{ key: "macro", points: 2 },
		{ key: "objectiveControl", points: 1 },
	],
};

const feed = (locale = "es-ES") =>
	renderInLocale(
		<EventFeed
			facts={[dragon] as never}
			second={12 * 60}
			names={teams}
			ids={teams}
			players={new Map()}
			ended
		/>,
		locale,
	);

test("#1271: «and N more» unfolds the remaining causes inside the feed and folds them back", async () => {
	await feed();
	const row = screen.getByRole("listitem");
	const more = within(row).getByRole("button", { name: "y 4 más" });
	expect(more.getAttribute("aria-expanded")).toBe("false");
	expect(row.querySelector("[data-cause-details]")).toBeNull();

	fireEvent.click(more);
	expect(more.getAttribute("aria-expanded")).toBe("true");
	const details = row.querySelector("[data-cause-details]") as HTMLElement;
	expect(details.id).toBe(more.getAttribute("aria-controls"));
	// The tooltip's sections, every cause listed: none is left as «and N more».
	const section = (name: string) =>
		within(details).getByRole("group", { name }).querySelectorAll("li");
	expect(section("Le ayudó")).toHaveLength(5);
	expect(section("Le frenó")).toHaveLength(2);
	expect(details.textContent).not.toMatch(/y \d+ más/);
	// The same rows of the feed: the same text size as the rest.
	expect(details.className).toMatch(/\btext-\[13px\]/);

	fireEvent.click(within(row).getByRole("button", { name: "Ver menos" }));
	expect(row.querySelector("[data-cause-details]")).toBeNull();
	expect(within(row).getByRole("button", { name: "y 4 más" })).toBeTruthy();
});

test("#1271: the keyboard unfolds and folds the causes too", async () => {
	const user = userEvent.setup();
	await feed("en-US");
	const row = screen.getByRole("listitem");
	const more = within(row).getByRole("button", { name: "and 4 more" });
	more.focus();
	await user.keyboard("{Enter}");
	expect(row.querySelector("[data-cause-details]")).toBeTruthy();
	const less = within(row).getByRole("button", { name: "Show less" });
	expect(document.activeElement).toBe(less);
	await user.keyboard(" ");
	expect(row.querySelector("[data-cause-details]")).toBeNull();
});
