import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 08 (#355): the game plans decide who starts a fight, and the feed says it.
const fight = {
	type: "match.event",
	game: 1,
	minute: 22,
	second: 12,
	kind: "fight",
	side: "red",
	initiator: "blue",
	zone: "mid",
	kills: [{ killer: "ruler", victim: "faker", assists: [] }],
	gold: { blue: 0, red: 300 },
	chance: 4800,
	causes: [{ key: "numbers", points: -40_000 }],
};
const older = { ...fight, minute: 20, initiator: undefined };

test.each([
	["es-ES", "La pelea la empieza T1."],
	["en-US", "T1 starts the fight."],
])(
	"in %s a fight says who started it, if it is known",
	async (locale, text) => {
		await renderInLocale(
			<EventFeed
				facts={[older, fight] as never}
				second={25 * 60}
				names={{ blue: "T1", red: "Gen.G" }}
				ids={{ blue: "T1", red: "Gen.G" }}
				players={new Map()}
				ended
			/>,
			locale,
		);
		expect(screen.getAllByText(text)).toHaveLength(1);
	},
);
