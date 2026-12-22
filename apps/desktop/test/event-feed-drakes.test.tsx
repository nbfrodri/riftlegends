import { DRAKES, type Drake } from "@rift-legends/contracts";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

// Plan 35 (#911, #912): each drake type weighs in its own contests, so the
// event and its causes say which one it is.
const dragon = (
	minute: number,
	side: "blue" | "red",
	drake?: Drake,
	causes: { key: string; points: number }[] = [],
) => ({
	type: "match.event",
	game: 1,
	minute,
	second: 0,
	kind: "dragon",
	side,
	...(drake && { drake }),
	zone: "dragon-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes,
});
const fight = (minute: number, causes: { key: string; points: number }[]) => ({
	...dragon(minute, "blue", undefined, causes),
	kind: "fight",
	zone: "mid",
});

const feed = (facts: unknown[], locale: string) =>
	renderInLocale(
		<EventFeed
			facts={facts as never}
			second={60 * 60}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={new Map()}
			ended
		/>,
		locale,
	);
const titles = () =>
	screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const sentences = () =>
	screen
		.getAllByRole("img")
		.map((tag) => tag.getAttribute("aria-label"))
		.filter((label) => label !== "T1" && label !== "Gen.G");

describe("the drake type in the event feed (#911)", () => {
	test.each([
		[
			"es-ES",
			[
				"Dragón infernal",
				"Dragón de montaña",
				"Dragón de océano",
				"Dragón de nube",
				"Dragón hextech",
				"Dragón químtech",
				"Dragón",
			],
		],
		[
			"en-US",
			[
				"Infernal dragon",
				"Mountain dragon",
				"Ocean dragon",
				"Cloud dragon",
				"Hextech dragon",
				"Chemtech dragon",
				"Dragon",
			],
		],
	])(
		"in %s a dragon says its type, and an old log says none",
		async (locale, expected) => {
			const types = [
				"infernal",
				"mountain",
				"ocean",
				"cloud",
				"hextech",
				"chemtech",
				undefined,
			] as const;
			// The feed goes from the last event to the first.
			await feed(
				types.map((type, i) => dragon(30 - i, "blue", type)),
				locale,
			);
			expect(titles()).toEqual(expected);
		},
	);

	test.each([
		[
			"es-ES",
			"los dragones capturados (infernal y nube ×2) y el alma de nube",
			"los dragones capturados (océano)",
		],
		[
			"en-US",
			"captured dragons (infernal and cloud ×2) and the cloud dragon soul",
			"captured dragons (ocean)",
		],
	])(
		"in %s the causes name the dragons of the side they favour",
		async (locale, helped, against) => {
			await feed(
				[
					dragon(6, "blue", "infernal"),
					dragon(11, "red", "ocean"),
					fight(12, [{ key: "dragons", points: -20_000 }]),
					dragon(16, "blue", "cloud"),
					dragon(21, "blue", "cloud"),
					fight(22, [
						{ key: "dragons", points: 40_000 },
						{ key: "soul", points: 20_000 },
					]),
					// Taken later: it does not count in the fights before it.
					dragon(27, "blue", "cloud"),
				],
				locale,
			);
			const [late, early] = sentences();
			expect(late).toContain(helped);
			expect(early).toContain(against);
		},
	);

	test("an old log without types keeps the plain causes", async () => {
		await feed(
			[
				dragon(6, "blue"),
				fight(12, [
					{ key: "dragons", points: 20_000 },
					{ key: "soul", points: 10_000 },
				]),
			],
			"es-ES",
		);
		expect(sentences()[0]).toContain(
			"los dragones capturados y el alma de dragón",
		);
	});

	test.each([
		["es-ES", "Venganza", "la venganza del dragón"],
		["en-US", "Vengeance", "dragon vengeance"],
	])(
		"in %s dragon vengeance is one of the causes (#912)",
		async (locale, tag, text) => {
			await feed(
				[
					dragon(11, "blue", "cloud", [
						{ key: "dragonVengeance", points: -20_000 },
					]),
				],
				locale,
			);
			expect(screen.getByText(tag)).toBeTruthy();
			expect(sentences()[0]).toContain(text);
		},
	);

	const SOULS = {
		"es-ES": {
			infernal: "Alma infernal para T1",
			mountain: "Alma de montaña para T1",
			ocean: "Alma de océano para T1",
			cloud: "Alma de nube para T1",
			hextech: "Alma hextech para T1",
			chemtech: "Alma químtech para T1",
		},
		"en-US": {
			infernal: "Infernal soul for T1",
			mountain: "Mountain soul for T1",
			ocean: "Ocean soul for T1",
			cloud: "Cloud soul for T1",
			hextech: "Hextech soul for T1",
			chemtech: "Chemtech soul for T1",
		},
	} as const;
	test.each(
		(["es-ES", "en-US"] as const).flatMap((locale) =>
			DRAKES.map((type) => [locale, type] as const),
		),
	)(
		"in %s the dragon that completes a soul says it is %s's (#913)",
		async (locale, type) => {
			await feed(
				[
					dragon(6, "red", "ocean"),
					dragon(11, "blue", "cloud"),
					dragon(16, "blue", type),
					dragon(21, "blue", type),
					dragon(26, "red", type),
					dragon(31, "blue", type),
				],
				locale,
			);
			const soul = screen.getByText(SOULS[locale][type]);
			const rows = screen.getAllByRole("listitem");
			// Only on the fourth of its side, the last event.
			expect(rows[0]?.contains(soul)).toBe(true);
			expect(screen.getAllByText(/Alma|soul for/)).toHaveLength(1);
		},
	);

	test("an old log names no soul (#913)", async () => {
		await feed(
			[6, 11, 16, 21].map((minute) => dragon(minute, "blue")),
			"es-ES",
		);
		expect(screen.queryByText(/Alma/)).toBeNull();
	});
});
