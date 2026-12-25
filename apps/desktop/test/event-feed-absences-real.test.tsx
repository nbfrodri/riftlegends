import { type MatchView, ROLES, type Side } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test } from "vitest";
import { scenario } from "../../../packages/core/match/calibration/scenarios";
import { MATCH_CONTESTS, playMatch } from "../../../packages/core/match/loop";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

// #2023: in this real game a chase goes on as the nexus falls (34:28). Its
// deaths after it were taken out (#1991), but the nexus still counts as missing
// the players who were in it.

const SEED = 30_201;
const SIDES = ["blue", "red"] as const;
const teams = { blue: "Forge", red: "Shoal" };
let game: ReturnType<typeof playMatch>;
beforeAll(() => {
	game = playMatch(scenario(0, SEED, "real"), MATCH_CONTESTS);
});
afterEach(cleanup);

test("#2023: the nexus gives nobody as dead without a death in the log", async () => {
	const { events, state } = game;
	const idOf = (side: Side, role: (typeof ROLES)[number]) =>
		state.context[side].players[role];
	const nexus = events.at(-1);
	if (nexus?.kind !== "nexus" || !nexus.down) throw new Error("no contest");
	const at = (nexus.minute - 1) * 60 + nexus.second;
	const { down } = nexus;
	const fallen = new Set(
		events
			.flatMap(({ kills }) => kills)
			.filter(({ respawnAt = 0 }) => respawnAt > at)
			.map(({ victim }) => victim),
	);
	// The game still has the case: red's support is missing without a death.
	expect(
		down.red.filter((role) => !fallen.has(state.context.red.players[role])),
	).toEqual(["support"]);

	await renderInLocale(
		<EventFeed
			facts={
				events.map((event) => ({
					type: "match.event",
					game: 1,
					...event,
				})) as MatchView["facts"]
			}
			second={at}
			names={teams}
			ids={teams}
			players={
				new Map(
					SIDES.flatMap((side) =>
						ROLES.map((role) => [
							idOf(side, role),
							{ side, role, handle: role, champion: "c1", championName: "" },
						]),
					),
				)
			}
			ended
		/>,
		"es-ES",
	);
	const row = within(screen.getAllByRole("listitem")[0] as HTMLElement);
	expect(
		row.getByRole("img", { name: /^Disputaron/ }).getAttribute("aria-label"),
	).toBe(
		"Disputaron 0 contra 1: su top, su jungla, su mid y su ADC estaban muertos y su support no estaba disponible. Los rivales tampoco tenían a su top, su jungla, su mid y su support. Shoal estaba en inferioridad.",
	);
});
