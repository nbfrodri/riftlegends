import { careerFacts, checkSavedCareer } from "@rift-legends/contracts";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "@rift-legends/core";
import { expect, it } from "vitest";
import { noPackagedContent } from "../../core/career/career.fixtures";
import { playYear } from "../../core/career/market-years.fixtures";
import { staffedCareer, staffPerson } from "../../core/career/staff.fixtures";
import { createCareer, recordOf, type Snapshot } from "../index";
import { meta } from "./toy";

it("M2: SQLite reads a pre-curve snapshot and the first staff.developed", () => {
	const { game } = staffedCareer([
		{ ...staffPerson("ana", "forge", { role: "analyst" }), birthDate: "1997" },
	]);
	const first = game.session();
	const snapshot: Snapshot<typeof first.state> = (state, previous) => ({
		...saveCareer(state, previous),
		gameDate: String(state.career?.season.season?.year),
	});
	const store = createCareer(":memory:", {
		meta,
		content: careerContent(first.state),
		record: recordOf(first, snapshot),
	});
	function restore() {
		const loaded = store.load();
		const series = [...loaded.closedSeries, ...loaded.series];
		const saved = checkSavedCareer(parseCareer({ ...loaded, series }));
		if (!saved) throw new Error("invalid career");
		const state = readCareer(
			noPackagedContent,
			saved,
			loaded.boardFacts,
			store.moves(),
			loaded.financeFacts,
			store.staffFacts(),
		);
		game.restore({ ...game.session(), state });
		return loaded;
	}
	try {
		playYear(game);
		game.send("staff.assign", {
			team: "forge",
			post: { role: "assistantCoach" },
			person: "ana",
		});
		store.save(recordOf(game.session(), snapshot, first.state));
		expect(JSON.parse(restore().state)).not.toHaveProperty("staffDevelopment");
		const before = game.session().state;
		const facts = game.send("career.nextSeason", {});
		store.save(recordOf(game.session(), snapshot, before));
		const saved = restore();
		const fact = saved.last.facts.find((row) => row.type === "staff.developed");
		expect(careerFacts.schema.parse(fact)).toEqual(
			facts.find((row) => row.type === "staff.developed"),
		);
		expect(game.season()?.season?.content.match.staff?.[0]).toMatchObject({
			knownRole: { role: "assistantCoach" },
			attributes: { analysis: 52 },
		});
	} finally {
		store.close();
	}
});
