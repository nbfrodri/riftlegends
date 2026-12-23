import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { presentClub } from "./club-names.ts";
import { parsePlayerCareers } from "./player-careers.ts";

test.each([
	["DAMWON Gaming", "DWG KIA", "Dplus Kia"],
	["SANDBOX Gaming", "Liiv SANDBOX", "FearX", "BNK FEARX"],
	["Splyce", "MAD Lions", "MAD Lions KOI", "Movistar KOI"],
	["Vivo Keyd", "Vivo Keyd Stars", "Keyd Stars"],
	["KaBuM! Orange", "KaBuM! Esports", "KaBuM! Ilha das Lendas"],
	["SinoDragon Gaming", "Dominus Esports", "ThunderTalk Gaming"],
	["Rogue (European Team)", "KOI (Spanish Team)", "Natus Vincere"],
])("#1980: %s and its later names are one club", (...names) => {
	expect(new Set(names.map(presentClub)).size).toBe(1);
});

test.each([
	["T1 Challengers", "T1"],
	["T1 Esports Academy Rookies", "SK Telecom T1"],
	["DWG KIA Challengers", "Dplus Kia"],
	["Anyone's Legend.Young", "Rogue Warriors"],
	["EDward Gaming Youth Team", "EDward Gaming"],
	["LGD Gaming Young Team", "LGD Gaming"],
	["Vitality.Bee", "Team Vitality"],
	["Karmine Corp Blue", "Karmine Corp"],
	["RED Academy", "RED Canids"],
	["paiN Gaming Academy", "PaiN Gaming"],
	["Suning-S", "Weibo Gaming"],
])("#1980: the academy %s belongs to %s", (academy, club) => {
	expect(presentClub(academy)).toBe(presentClub(club));
});

test("#1980: different clubs stay apart, also with a similar name", () => {
	const names = [
		"Ultra Prime",
		"Unlimited Potential",
		"Team Liquid",
		"T1",
		"Gen.G",
		"Movistar KOI",
		"Natus Vincere",
	];
	expect(new Set(names.map(presentClub)).size).toBe(names.length);
});

test.each([
	["Movistar Riders", "MAD Lions"],
	["Six Karma", "Movistar R7"],
	["Falkol", "Prodigy Esports"],
	["Team Secret (Vietnamese Team)", "Team Whales"],
])("#1980: %s and %s merged later, so they were two clubs", (one, other) => {
	expect(presentClub(one)).not.toBe(presentClub(other));
});

test("#1980: the present name of a club is its own present name", async () => {
	const { players } = parsePlayerCareers(
		await readFile(
			new URL(
				"../../packages/core/content/real/player-careers.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	for (const { years } of players)
		for (const name of years.flatMap(({ clubs }) => clubs)) {
			const club = presentClub(name);
			expect(presentClub(club), name).toBe(club);
		}
});
