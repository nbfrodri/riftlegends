import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { CompositionPlans } from "../src/renderer/draft/composition-plans";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 08 (#355): before a game, the player sees what each composition goes
// for and avoids, with how much and when.
const compositions = {
	own: {
		identities: ["collapse", "ambush"],
		plays: [
			{ play: "engage", when: "from14", percent: 47 },
			{ play: "poke", when: "always", percent: -23 },
			{ play: "objectiveFight", when: "from14", percent: 13 },
			{ play: "sidePressure", when: "always", percent: -11 },
			{ play: "hunt", when: "always", percent: 8 },
		],
	},
	rival: { identities: [], plays: [] },
} as const;

const show = (locale: string) =>
	renderInLocale(
		<CompositionPlans compositions={compositions as never}>
			{null}
		</CompositionPlans>,
		locale,
	);

test("names the plan of the composition and its strongest plays", async () => {
	await show("en-US");
	const mine = screen.getByRole("group", { name: "Your composition" });
	expect(within(mine).getByText("Engage with Pick")).toBeTruthy();
	const plays = within(mine).getAllByRole("listitem");
	expect(plays).toHaveLength(4);
	expect(plays[0]?.textContent).toContain("Starting fights 47% more");
	expect(plays[1]?.textContent).toContain("Poke sieges 23% less");
	expect(plays[0]?.textContent).toMatch(
		/looks for this play 47% more.*from 14:00.*opponent.*game/i,
	);
	expect(plays[1]?.textContent).toMatch(
		/looks for this play 23% less.*all game.*opponent.*game/i,
	);
});

test("each play explains the preference, timing and influence of the rival", async () => {
	await show("es-ES");
	const mine = screen.getByRole("group", { name: "Tu composición" });
	expect(
		within(mine).getByText(
			/busca esta jugada un 47 % más.*desde el 14:00.*rival.*partida/i,
		),
	).toBeTruthy();
	expect(
		within(mine).getByText(
			/busca esta jugada un 23 % menos.*toda la partida.*rival.*partida/i,
		),
	).toBeTruthy();
});

test("a composition without a plan says so", async () => {
	await show("es-ES");
	const rival = screen.getByRole("group", { name: "Composición rival" });
	expect(within(rival).getByText("Sin un plan claro")).toBeTruthy();
	expect(within(rival).queryByRole("listitem")).toBeNull();
});
