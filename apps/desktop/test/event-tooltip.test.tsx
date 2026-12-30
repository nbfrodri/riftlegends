import { MATCH_EVENTS } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
const nexus = {
	type: "match.event",
	game: 1,
	minute: 30,
	second: 18,
	kind: "nexus",
	side: "red",
	zone: "base-blue",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [
		{ key: "numbers", points: 40 },
		{ key: "teamfight", points: 12 },
		{ key: "vision", points: 5 },
		{ key: "gold", points: 3 },
		{ key: "structures", points: -8 },
	],
	down: { blue: ["top", "jungle", "mid", "bot"], red: ["top"] },
	onCooldown: {
		blue: [{ role: "jungle", resource: "ult" }],
		red: [{ role: "support", resource: "ult" }],
	},
};

async function openTooltip(locale: string, event: object) {
	await renderInLocale(
		<EventFeed
			facts={[event] as never}
			second={30 * 60}
			names={teams}
			ids={teams}
			players={new Map()}
			ended
		/>,
		locale,
	);
	const user = userEvent.setup();
	await user.hover(
		within(screen.getByRole("listitem")).getByRole("img", {
			name: /^Ventaja|^Helped/,
		}),
	);
	return await screen.findByRole("tooltip");
}

/** The points of each section, by its title. */
const sections = (tip: HTMLElement) =>
	Object.fromEntries(
		within(tip)
			.getAllByRole("group")
			.map((group) => [
				within(group).getByRole("heading").textContent,
				within(group)
					.getAllByRole("listitem")
					.map((item) => item.textContent),
			]),
	);

test("#1050: the tooltip of an event has a section for what helped, what held back and the contest", async () => {
	const tip = await openTooltip("es-ES", nexus);
	expect(sections(tip)).toEqual({
		// Each weight is its share of everything that decided the event.
		"Le ayudó": [
			"Los jugadores disponibles59\u00a0%",
			"Las peleas de equipo18\u00a0%",
			"La visión7\u00a0%",
			"El oro del equipo4\u00a0%",
		],
		"Le frenó": ["Las estructuras enemigas destruidas12\u00a0%"],
		Disputa: [
			"Disputaron 1 contra 4: su top, su jungla, su mid y su ADC no estaban disponibles. Los rivales tampoco tenían a su top.",
			"Shoal disputó el objetivo sin la ulti de su support. Forge disputó el objetivo sin la ulti de su jungla.",
			"El oro pesa mucho más en peleas, asedios y objetivos que en las líneas y la jungla, y sobre todo desde el segundo barón. Ahí pesa menos hasta el 20:00, y menos aún hasta el 15:00. Mientras un equipo tiene el efecto del Barón, cuenta poco en las peleas.",
		],
	});
});

/** The plays where gold weighs far more than in a lane or the jungle. */
const HEAVY_GOLD: ReadonlySet<string> = new Set([
	"fight",
	"siege",
	"tower",
	"inhibitor",
	"nexus",
	"grub",
	"dragon",
	"herald",
	"baron",
	"elder",
]);

test.each(MATCH_EVENTS.map((kind) => [kind, HEAVY_GOLD.has(kind)] as const))(
	"#1926: whether a %s with gold among its causes says that gold weighs more there: %s",
	async (kind, says) => {
		const tip = await openTooltip("en-US", {
			...nexus,
			kind,
			// A lane with nothing to tell shows no causes.
			plates: { blue: 0, red: 1 },
			causes: [
				{ key: "gold", points: 40 },
				{ key: "vision", points: 5 },
			],
			down: undefined,
			onCooldown: undefined,
		});
		expect(sections(tip).Contest).toEqual(
			says
				? [
						"Gold weighs far more in fights, sieges and objectives than in the lanes and the jungle, most of all from the second baron on. There it weighs less until 20:00, and even less until 15:00. While a team has the Baron buff, it counts for little in fights.",
					]
				: undefined,
		);
	},
);

test.each([
	[14, undefined],
	[15, "Gold weighs far more"],
] as const)(
	"#2028: a tower of minute %i, taken in its lane before 14:00, says that gold weighs more: %s",
	async (minute, says) => {
		const tip = await openTooltip("en-US", {
			...nexus,
			minute,
			kind: "tower",
			zone: "lane-top",
			tier: 1,
			causes: [{ key: "gold", points: 40 }],
			down: undefined,
			onCooldown: undefined,
		});
		const [text] = sections(tip).Contest ?? [];
		expect(text?.slice(0, 20)).toBe(says);
	},
);

test("#1926: a fight decided by something else says nothing of gold", async () => {
	const tip = await openTooltip("en-US", {
		...nexus,
		kind: "fight",
		causes: [{ key: "numbers", points: 40 }],
		down: undefined,
		onCooldown: undefined,
	});
	expect(Object.keys(sections(tip))).toEqual(["Helped"]);
});

test("#1050: sections without points are left out", async () => {
	const tip = await openTooltip("es-ES", {
		...nexus,
		causes: [{ key: "teamfight", points: 12 }],
		down: undefined,
		onCooldown: undefined,
	});
	expect(Object.keys(sections(tip))).toEqual(["Le ayudó"]);
});

test("#1050: the tooltip reads in English and has no middle dot", async () => {
	const tip = await openTooltip("en-US", nexus);
	expect(Object.keys(sections(tip))).toEqual([
		"Helped",
		"Held back",
		"Contest",
	]);
	expect(tip.textContent).not.toContain("·");
});

test("#1050: the event's accessible name keeps the whole sentence", async () => {
	await openTooltip("es-ES", nexus);
	expect(
		screen.getByRole("img", {
			name: "Ventaja por los jugadores disponibles, las peleas de equipo, la visión y el oro del equipo. Desventaja por las estructuras enemigas destruidas.",
		}),
	).toBeTruthy();
});

test("#1050: a long list shows its heaviest causes and says how many more there are", async () => {
	const keys = [
		"numbers",
		"teamfight",
		"vision",
		"gold",
		"macro",
		"structures",
	];
	const tip = await openTooltip("en-US", {
		...nexus,
		down: undefined,
		onCooldown: undefined,
		causes: keys.map((key, i) => ({ key, points: 60 - i * 10 })),
	});
	const items = sections(tip).Helped ?? [];
	expect(items).toHaveLength(6);
	expect(items.at(-1)).toBe("and 1 more");
});

test("#1050: a cause under 1 % of the total reads as less than 1 %", async () => {
	const tip = await openTooltip("en-US", {
		...nexus,
		down: undefined,
		onCooldown: undefined,
		causes: [
			{ key: "numbers", points: 5000 },
			{ key: "vision", points: 1 },
		],
	});
	expect(sections(tip).Helped).toEqual([
		"The players available100%",
		"Vision<1%",
	]);
});

test("#1839 I8: short cause lists expose weights on keyboard focus", async () => {
	await renderInLocale(
		<EventFeed
			facts={[{ ...nexus, causes: nexus.causes.slice(0, 2) }] as never}
			second={1800}
			names={teams}
			ids={teams}
			players={new Map()}
			ended
		/>,
	);
	const tag = screen.getByRole("img", { name: /^Helped/ });
	expect(tag.tabIndex).toBe(0);
	tag.focus();
	expect((await screen.findByRole("tooltip")).textContent).toContain("77%");
	expect(tag.getAttribute("aria-description")).toContain("77%");
});
test("#1839 I14: cause groups are named by their translated headings", async () => {
	const tip = await openTooltip("es-ES", nexus);
	for (const name of ["Le ayudó", "Le frenó", "Disputa"])
		expect(within(tip).getByRole("group", { name })).toBeTruthy();
});
