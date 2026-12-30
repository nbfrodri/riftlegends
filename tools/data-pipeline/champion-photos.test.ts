import { expect, test } from "vitest";
import type { PastTitle } from "../../packages/contracts/draft/real-past-titles.ts";
import { championPhotos } from "./champion-photos.ts";
import type { ApiTeam } from "./logos.ts";

// Plan 27, R7 (#2220): the photos of who won or lost a final, from any team of
// lolesports.com, only when the team says that it is the same person.

const club = (name: string, id: string, ...squad: string[]) => ({
	...{ name, id },
	squad: squad.map((person): PastTitle["champion"]["squad"][number] => [
		person,
		person.replace(/~.*$/, ""),
		"mid",
		9,
	]),
});
const title: PastTitle = {
	...{ year: 2018, event: "league", name: "NA LCS 2018 Spring" },
	champion: club("Counter Logic Gaming", "NRG", "Ace", "Twin~1"),
	runnerUp: club("Cloud9", "Cloud9", "Bee"),
	places: [],
};
const folder = "https://static.lolesports.com/players/";
const team = (name: string, ...handles: string[]): ApiTeam => ({
	...{ slug: name, name, code: name, image: null, homeLeague: null },
	status: "archived",
	players: handles.map((handle) => ({
		...{ handle, role: null },
		image: `${folder}${name.replace(/\W/g, "")}-${handle}.png`,
	})),
});
const found = (teams: ApiTeam[], titles = [title]) =>
	championPhotos(titles, teams).map(({ player, url }) => [
		player,
		url.href.slice(folder.length),
	]);

test("R7: a club he played a final for says who he is, by any of its names", () => {
	expect(
		found([team("NRG", "ace"), team("Cloud9 Academy", "Bee", "Other")]),
	).toEqual([
		["Ace", "NRG-ace.png"],
		["Bee", "Cloud9Academy-Bee.png"],
	]);
});

test("R7: the same nick in any other team is nobody", () => {
	expect(found([team("Ace", "Ace"), team("LCK Legends", "Bee")])).toEqual([]);
});

test("R7: the legends of his league say it too, unless others share his nick", () => {
	expect(found([team("LCS Legends", "Ace", "Twin")])).toEqual([
		["Ace", "LCSLegends-Ace.png"],
	]);
	expect(found([team("CLG", "Twin")])).toEqual([["Twin~1", "CLG-Twin.png"]]);
});

test("R7: two with the same nick in one club, or no photo, is nobody", () => {
	const both = {
		...title,
		champion: club("Cloud9", "Cloud9", "Twin~1", "Twin~2"),
	};
	expect(found([team("Cloud9", "Twin")], [both])).toEqual([]);
	const [empty] = [team("NRG", "Ace")];
	for (const player of empty?.players ?? [])
		player.image = `${folder}silhouette.png`;
	expect(found(empty ? [empty] : [])).toEqual([]);
});
