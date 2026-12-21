import { join } from "node:path";
import { competitionViews } from "@rift-legends/contracts";
import { careerLibrary, openCareer } from "@rift-legends/persistence";
import { expect, it } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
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
		const { position, state, meta } = store.load();
		const facts = [
			{
				type: "market.transferred",
				player: "forge-top",
				from: "forge",
				to: "shoal",
				position,
			},
			{
				type: "market.transferred",
				player: "shoal-top",
				from: "shoal",
				to: "forge",
				position: position + 1,
			},
			{
				type: "contract.expired",
				player: "breakwater-mid",
				team: "breakwater",
				position: position + 2,
			},
		];
		store.save({
			position: position + facts.length,
			state,
			gameDate: meta.gameDate,
			last: { expectedPosition: position, key: "synthetic", facts },
		});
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
	library.import("rebuilt", file);
	const imported = client(host({ packaged: false }));
	imported.send("career.load", { id: "rebuilt" });
	expect(imported.query("content.database", {}).players).toEqual(squads);
	expect(imported.query("season.matchView", { series, game: 1 })).toEqual(
		replay,
	);
});
