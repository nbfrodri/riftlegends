import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
const players = new Map(
	(["blue", "red"] as const).flatMap((side) =>
		(["top", "jungle", "mid", "bot", "support"] as const).map((role) => [
			`${side}-${role}`,
			{
				side,
				role,
				handle: `${side} ${role}`,
				champion: "c1",
				championName: "",
			},
		]),
	),
);

const event = (second: number, extra: object) => ({
	type: "match.event",
	game: 1,
	minute: 20,
	second,
	kind: "fight",
	side: "red",
	zone: "lane-mid",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [{ key: "numbers", points: 40 }],
	...extra,
});

const BACK = 19 * 60 + 45;
/** Blue's top dies at 19:10 and is back at 19:45; its jungler falls at 19:25. */
const exchange = event(10, {
	kills: [
		{
			killer: "red-mid",
			victim: "blue-top",
			assists: [],
			respawnAt: BACK,
		},
		{
			killer: "red-mid",
			victim: "blue-jungle",
			assists: [],
			fightSecond: 15,
			respawnAt: BACK + 15,
		},
	],
});
const down = { blue: ["top", "jungle"], red: [] };

const feed = (facts: readonly object[], locale = "es-ES") =>
	renderInLocale(
		<EventFeed
			facts={facts as never}
			second={21 * 60}
			names={teams}
			ids={teams}
			players={players}
			ended
		/>,
		locale,
	);
/** The latest event of the log, which comes first. */
const latest = () => within(screen.getAllByRole("listitem")[0] as HTMLElement);

const BOTH =
	"Disputaron 3 contra 5: su top estaba muerto y su jungla no estaba disponible.";

test("#2023: only who had already fallen when it began is said to be dead", async () => {
	// The jungler is still in the fight in which he falls five seconds later.
	await feed([exchange, event(20, { kind: "dragon", down })]);
	expect(
		latest().getByRole("img", {
			name: `${BOTH} Forge estaba en inferioridad.`,
		}),
	).toBeTruthy();
});

test("#2023: the tooltip of the causes says the same", async () => {
	await feed([exchange, event(20, { kind: "dragon", down })]);
	await userEvent
		.setup()
		.hover(latest().getByRole("img", { name: /^Ventaja/ }));
	const contest = within(await screen.findByRole("tooltip")).getByRole(
		"group",
		{ name: "Disputa" },
	);
	expect(within(contest).getByRole("listitem").textContent).toBe(BOTH);
});

test("#2023: who is back is not dead, from the second he respawns", async () => {
	const missing = { blue: ["top"], red: [] };
	const contest = (second: number) =>
		feed([exchange, event(second, { kind: "dragon", down: missing })], "en-US");
	await contest(44);
	expect(
		latest().getByRole("img", { name: /their top was dead/ }),
	).toBeTruthy();
	cleanup();
	await contest(45);
	expect(
		latest().getByRole("img", { name: /their top was not available/ }),
	).toBeTruthy();
});
