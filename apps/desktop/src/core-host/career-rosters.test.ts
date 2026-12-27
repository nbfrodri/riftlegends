import { join } from "node:path";
import { competitionViews, contentDatabase } from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	packagedDraftContent,
	packagedMatchContent,
} from "@rift-legends/core";
import { careerLibrary, openCareer } from "@rift-legends/persistence";
import { expect, it } from "vitest";
import { staffPerson } from "../../../../packages/core/career/staff.fixtures";
import {
	careerFolder,
	careerId,
	client,
	forge,
	saveFacts,
	simulateFirstSeries,
} from "./career.fixtures";

const { host, folder } = careerFolder();
const exported = careerFolder();

it("keeps squads and past AI games after reopening and an export/import round trip", async () => {
	const core = host();
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	simulateFirstSeries(game);
	const series = competitionViews.teamProfile.parse(
		game.query("team.profile", { team: "forge" }),
	).series[0]?.series;
	const replay = game.query("season.matchView", { series, game: 1 });
	core.close();
	const store = openCareer(join(folder(), `${id}.sqlite`));
	try {
		saveFacts(store, [
			{
				type: "market.transferred",
				player: "forge-top",
				from: "forge",
				to: "shoal",
			},
			{
				type: "market.transferred",
				player: "shoal-top",
				from: "shoal",
				to: "forge",
			},
			{
				type: "contract.expired",
				player: "breakwater-mid",
				team: "breakwater",
			},
		]);
	} finally {
		store.close();
	}
	const second = host({ packaged: false });
	const reopened = client(second);
	reopened.send("career.load", { id });
	expect(reopened.query("content.database", {}).players).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ id: "forge-top", team: "shoal" }),
			expect.objectContaining({ id: "breakwater-mid", team: null }),
		]),
	);
	expect(
		reopened.query("team.profile", { team: "forge" }).players,
	).toContainEqual(expect.objectContaining({ id: "shoal-top" }));
	expect(reopened.query("season.matchView", { series, game: 1 })).toEqual(
		replay,
	);
	const squads = reopened.query("content.database", {}).players;
	second.close();
	const library = careerLibrary(folder());
	const file = join(exported.folder(), "squads.rlcareer");
	await library.export(id, file);
	await library.import("rebuilt", file);
	const imported = client(host({ packaged: false }));
	imported.send("career.load", { id: "rebuilt" });
	expect(imported.query("content.database", {}).players).toEqual(squads);
	expect(imported.query("season.matchView", { series, game: 1 })).toEqual(
		replay,
	);
});

it("keeps the staff in its club, or without one, after reopening (#1938)", () => {
	const staff = [
		staffPerson("ana", "forge", { role: "headCoach" }),
		staffPerson("bo", "forge", { role: "assistantCoach" }),
		staffPerson("cy", "shoal", { role: "psychologist" }),
	];
	const core = host({
		fictional: () => ({
			content: packagedDraftContent,
			match: { ...packagedMatchContent, staff },
			version: CONTENT_VERSION,
		}),
	});
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	// The career keeps the posts its manager set.
	game.send("staff.assign", {
		team: "forge",
		post: { role: "headCoach" },
		person: "bo",
		swap: true,
	});
	core.close();
	const store = openCareer(join(folder(), `${id}.sqlite`));
	try {
		saveFacts(store, [
			{
				type: "staff.signed",
				person: "ana",
				from: "forge",
				to: "shoal",
				post: { role: "headCoach" },
				fee: 0,
				contract: { salary: 1, untilSeason: 2027, buyout: 1 },
			},
			{ type: "contract.expired", staff: "cy", team: "shoal" },
		]);
	} finally {
		store.close();
	}
	const reopened = client(host({ packaged: false }));
	reopened.send("career.load", { id });
	const view = contentDatabase.parse(reopened.query("content.database", {}));
	expect(view.staff?.members.map((m) => [m.id, m.team])).toEqual([
		["ana", "shoal"],
		["bo", "forge"],
		["cy", null],
	]);
	const empty = { analysts: [], positionalCoaches: {} };
	expect(view.staff?.positions).toMatchObject({
		forge: { ...empty, headCoach: "bo" },
		shoal: { ...empty, headCoach: "ana" },
	});
	expect(view.staff?.positions.forge).not.toHaveProperty("assistantCoach");
	expect(view.staff?.positions.shoal).not.toHaveProperty("psychologist");
});

it("returns comparison ranges only for players outside the managed club", () => {
	const game = client(host());
	game.send("career.create", forge);
	const { players } = contentDatabase.parse(
		game.query("content.database", { scouting: true }),
	);
	expect(players.find((p) => p.id === "forge-top")?.ranges).toBeUndefined();
	const rival = players.find((p) => p.id === "shoal-top");
	expect(rival?.ranges).toBeDefined();
	for (const range of Object.values(rival?.ranges ?? {}))
		expect(range.max - range.min).toBe(8);
});
