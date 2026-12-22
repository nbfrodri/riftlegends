import type { MapSnapshot } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { teamMap } from "../src/renderer/match/team-map";
import { TeamPanel } from "../src/renderer/match/team-panel";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const intact = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];

// #1087: the active buffs and the dragon soul are listed in their team's
// panel, with what is left of each, and a full accessible name.
test("the team panel lists its active buffs and the soul", async () => {
	await renderInLocale(
		<TeamPanel
			side="blue"
			id="forge"
			name="Forge"
			view={teamMap(
				{ ...intact, soul: true, buffs: { ...intact.buffs, baron: 3 } },
				60,
			)}
		/>,
		"es-ES",
	);
	const list = within(
		screen.getByRole("region", { name: "Estructuras y objetivos de Forge" }),
	).getByRole("list", { name: "Efectos activos" });
	const items = within(list).getAllByRole("listitem");
	expect(items.map((li) => li.textContent)).toEqual([
		"Barón 02:00",
		"Alma de dragón",
	]);
	expect(
		within(list).getByLabelText("Efecto del Barón, 02:00 restantes"),
	).toBeTruthy();
	expect(within(list).getByLabelText("Alma de dragón")).toBeTruthy();
});

test.each([
	["es-ES", "Efectos activos", "Alma de montaña"],
	["en-US", "Active effects", "Mountain soul"],
])("in %s the soul says its type (#913)", async (locale, list, soul) => {
	await renderInLocale(
		<TeamPanel
			side="blue"
			id="forge"
			name="Forge"
			view={teamMap({ ...intact, soul: true, soulType: "mountain" }, 60)}
		/>,
		locale,
	);
	expect(
		within(screen.getByRole("list", { name: list })).getByLabelText(soul)
			.textContent,
	).toBe(soul);
});

test("a team without buffs lists none", async () => {
	await renderInLocale(
		<TeamPanel side="red" id="shoal" name="Shoal" view={teamMap(intact, 60)} />,
		"es-ES",
	);
	expect(screen.queryByRole("list", { name: "Efectos activos" })).toBeNull();
});

// #1049: a long name was cut off; the panel shows only the team's logo, with
// its name as the accessible name and in the tooltip, and no name as text.
test("the team panel is titled by its logo, not by the team's name as text", async () => {
	await renderInLocale(
		<TeamPanel
			side="red"
			id="hanwha"
			name="Hanwha Life Esports"
			view={teamMap(intact, 60)}
		/>,
		"es-ES",
	);
	const panel = screen.getByRole("region", {
		name: "Estructuras y objetivos de Hanwha Life Esports",
	});
	expect(panel.textContent).not.toContain("Hanwha");
	const logo = within(panel).getByRole("img", { name: "Hanwha Life Esports" });
	expect(logo.getAttribute("data-tooltip")).toBe("Hanwha Life Esports");
	expect(within(panel).queryByRole("heading", { level: 2 })).toBeNull();
});
