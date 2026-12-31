import { describe, expect, test } from "vitest";
import teams from "../../../packages/core/content/real/teams.json";
import { contrast } from "../../../packages/ui-kit/test/colour-vision";
import {
	areAlike,
	clubColours,
	crestGround,
	darkZone,
	NIGHT,
} from "../src/renderer/assets/club-colours";

// The colours of the clubs in the covers of the news (#2255): every club of
// the real content has been looked at, and its crest is seen on its zone.

/**
 * What each logo is read by, taken from its picture: its colour or, if it has
 * several, the one that stands out most of those that fill or outline it.
 */
const LOGOS: Readonly<Record<string, string>> = {
	"Gen.G": "#d2b883",
	"Bilibili Gaming": "#34d0f4",
	T1: "#e4002b",
	"Hanwha Life Esports": "#f37321",
	"Anyone's Legend": "#c32b2b",
	"Dplus Kia": "#ffffff",
	"Top Esports": "#ff3e24",
	"G2 Esports": "#ffffff",
	"Ninjas in Pyjamas.CN": "#d8ff00",
	"LNG Esports": "#03ffff",
	"KT Rolster": "#ff0a07",
	"BNK FEARX": "#ffd200",
	"JD Gaming": "#cd1733",
	"Team Secret Whales": "#ffffff",
	"Weibo Gaming": "#e60012",
	"HANJIN BRION": "#ffffff",
	"Invictus Gaming": "#ffffff",
	"Karmine Corp": "#00e7ff",
	"Nongshim RedForce": "#ffffff",
	"LGD Gaming": "#ffffff",
	"Kiwoom DRX": "#f2f1f0",
	"Team WE": "#e42125",
	"Ultra Prime": "#ffffff",
	"Oh My God": "#fe9f35",
	"DN SOOPers": "#0b51ef",
	"Movistar KOI": "#4b9bec",
	"ThunderTalk Gaming": "#1ed7ed",
	"EDward Gaming": "#fafafa",
	"LYON (2024 American Team)": "#b69c76",
	"Team Liquid": "#eeefef",
	"Team Vitality": "#ffff00",
	"Natus Vincere": "#ffec00",
	GIANTX: "#ffffff",
	"Deep Cross Gaming": "#ffffff",
	Fnatic: "#ff5900",
	"GAM Esports": "#febe10",
	Cloud9: "#00aeef",
	FURIA: "#ffffff",
	"SK Gaming": "#ffffff",
	"CTBC Flying Oyster": "#ffffff",
	"Fukuoka SoftBank HAWKS gaming": "#ffffff",
	LØS: "#f15832",
	"MVK Esports": "#ffffff",
	Shifters: "#7952b8",
	"Ground Zero Gaming": "#ffffff",
	FlyQuest: "#02894b",
	"Team Heretics": "#ffffff",
	LOUD: "#13ff00",
	Sentinels: "#ce0037",
	"RED Canids": "#ffffff",
	"Shopify Rebellion": "#ffffff",
	Disguised: "#fab450",
	"Fluxo W7M": "#ffffff",
	"Keyd Stars": "#5c2a82",
	"PaiN Gaming": "#ffffff",
	Dignitas: "#ffcd00",
	"DetonatioN FocusMe": "#ffffff",
	Leviatan: "#ffffff",
};

/** What nobody has given colours to: second divisions, made-up clubs. */
const neutral = clubColours("forge");

test.each(teams.map(({ id }) => id))("%s has colours of its own", (id) => {
	expect(clubColours(id)).not.toBe(neutral);
});

test("a club without colours has the neutral ones, whatever its name", () => {
	expect(clubColours("Forge Academy")).toBe(neutral);
	expect(clubColours("constructor")).toBe(neutral);
});

test("two clubs of nearly the same colour are known to be alike", () => {
	expect(areAlike("Team Vitality", "Natus Vincere")).toBe(true);
	expect(areAlike("Team Vitality", "T1")).toBe(false);
	expect(areAlike("forge", "shoal")).toBe(true);
});

describe.each([...teams.map(({ id }) => id), "forge"])(
	"the colours of %s",
	(id) => {
		const { field, zone } = clubColours(id);

		// WCAG 1.4.11: what draws something is told from what is next to it.
		test("are told from each other", () => {
			expect(contrast(field, zone)).toBeGreaterThanOrEqual(3);
		});
	},
);

// Where a crest stands in a cover: on its zone, on the dark one next to the
// colour of another club, or on the night, over a light plate if it needs one.
test.each(teams.map(({ id }) => id))("the logo of %s is seen", (id) => {
	const logo = LOGOS[id] ?? "";
	for (const ground of [clubColours(id).zone, darkZone(id), NIGHT])
		expect(
			contrast(logo, crestGround(id, ground)),
			ground,
		).toBeGreaterThanOrEqual(3);
});
