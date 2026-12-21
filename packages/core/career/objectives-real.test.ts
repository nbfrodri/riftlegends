import { describe, expect, it } from "vitest";
import { max } from "../math/int";
import { careerCore, type Fact, reread } from "./career.fixtures";

// Plan 14, O3 and O4 with the real formats (slow group): a career whose coach
// plays every series of the year gets one verdict per objective, each in the
// block that decides it.

/** Plays the career's year, the user's series as AI series; one entry per block. */
function* delegateTheYear(game: ReturnType<typeof careerCore>) {
	for (;;) {
		const pending = game.season()?.season?.pending;
		if (pending) {
			yield game.send("season.simulateSeries", { series: pending });
			continue;
		}
		const { day } = game.query("season.overview", {}) as { day: number | null };
		if (day === null) return;
		yield game.send("season.playDay", { day });
	}
}

describe("the board with the real formats", () => {
	it("resolves each LCK split when its last stage ends, and Worlds by its places", () => {
		const game = careerCore();
		const created = game.send("career.create", {
			team: "Hanwha Life Esports",
			seed: 21,
		});
		const blocks: Fact[][] = [created, ...delegateTheYear(game)];
		const [set] =
			blocks[0]?.filter(({ type }) => type === "career.objectivesSet") ?? [];
		const objectives = (set?.objectives ?? []) as { id: string }[];
		const verdicts = blocks.flatMap((facts, block) =>
			facts
				.filter(({ type }) => type === "career.objectiveResolved")
				.map((fact) => ({ block, ...fact, objective: fact.objective })),
		);
		expect(verdicts.map(({ objective }) => objective)).toEqual(
			objectives.map(({ id }) => id),
		);
		const finished = (stage: string) =>
			blocks.findIndex((facts) =>
				facts.some(
					(fact) =>
						fact.type === "competition.stageFinished" &&
						fact.competition === "LCK" &&
						fact.stage === stage,
				),
			);
		const at = (id: string) =>
			verdicts.find(({ objective }) => objective === id);
		expect(at("LCK/winter")?.block).toBe(finished("cup-playoffs"));
		expect(at("LCK/spring")?.block).toBe(finished("road-to-msi"));
		expect(at("LCK/summer")?.block).toBe(finished("season-playoffs"));

		const worlds = blocks.findIndex((facts) =>
			facts.some(
				(fact) =>
					fact.type === "competition.qualified" &&
					fact.to === "worlds" &&
					fact.team === "Hanwha Life Esports",
			),
		);
		// LCK's four Worlds places all come from its season playoffs.
		expect(at("qualify")).toMatchObject({
			block: finished("season-playoffs"),
			met: worlds >= 0,
			qualified: worlds >= 0 ? "worlds" : null,
		});
	}, 180_000);

	it("offers an AI vacancy on the verdict day and lets the user take it mid-season (D6)", () => {
		const game = careerCore();
		const team = "Gen.G";
		game.send("career.create", { team, seed: 7 });
		for (const block of delegateTheYear(game))
			expect(
				block.some(
					({ type }) =>
						type === "career.managerLeft" || type === "career.vacancyOpened",
				),
			).toBe(false);
		game.send("career.nextSeason", {});
		const managers = game.session().state.career?.managers;
		for (const block of delegateTheYear(game)) {
			const offer = block.find(
				({ type, kind }) =>
					type === "career.offerReceived" && kind === "vacancy",
			);
			if (!offer) continue;
			const season = game.season()?.season;
			if (!season) throw new Error("no season");
			const manager = managers?.find((m) => m.team === offer.team);
			expect(manager).toBeDefined();
			expect(block).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						type: "career.managerLeft",
						manager: manager?.id,
						team: offer.team,
						reason: "sacked",
					}),
					expect.objectContaining({
						type: "career.vacancyOpened",
						team: offer.team,
					}),
				]),
			);
			const day = [...season.playedDays.values()].reduce(max);
			expect(offer.offerId).toBe(`offer-${season.year}-${day}-${offer.team}`);
			expect(game.query("season.overview", {}).day).not.toBeNull();
			const session = game.session();
			const accept = () => {
				if (season.pending)
					game.send("season.simulateSeries", { series: season.pending });
				return game.send("career.acceptOffer", { offerId: offer.offerId });
			};
			const accepted = accept();
			expect(accepted[0]).toMatchObject({
				type: "career.offerAccepted",
				from: team,
				to: offer.team,
			});
			const back = reread(session.state);
			expect(
				back.career?.managers.find((m) => m.id === manager?.id)?.team,
			).toBeNull();
			expect(back.career?.offers).toEqual(session.state.career?.offers);
			game.restore({ ...session, state: back });
			expect(accept()).toEqual(accepted);
			expect(game.season()?.season?.humanTeam).toBe(offer.team);
			return;
		}
		throw new Error("No mid-season vacancy offer");
	}, 180_000);
});
