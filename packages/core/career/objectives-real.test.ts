import { beforeAll, describe, expect, it } from "vitest";
import { careerCore, type Fact, reread } from "./career.fixtures";

// Plan 14, O3 and O4 with the real formats (slow group): a career whose coach
// plays every series of the year gets one verdict per objective, each in the
// block that decides it.

/** Plays the career's year, the user's series as AI series; one entry per block. */
function* delegateTheYear(
	game: ReturnType<typeof careerCore>,
	options: { maxSeries?: number } = {},
) {
	for (;;) {
		const pending = game.season()?.season?.pending;
		if (pending) {
			yield game.send("season.simulateSeries", { series: pending });
			continue;
		}
		const { day } = game.query("season.overview", {}) as { day: number | null };
		if (day === null) return;
		yield game.send("season.playDay", { day, ...options });
	}
}

const recordedDay = (block: Fact[]) =>
	block.find(({ type }) => type === "competition.seriesRecorded")?.day;

/** Leave the offer unanswered until the first batch on or past its deadline. */
function checkExpiry(
	game: ReturnType<typeof careerCore>,
	{
		offerId,
		team,
		expires,
	}: { offerId: string; team: string; expires: number },
) {
	for (const block of delegateTheYear(game, { maxSeries: 1 })) {
		const expired = block.filter(
			(fact) => fact.type === "career.offerExpired" && fact.offerId === offerId,
		);
		const day = recordedDay(block);
		const hired = block.filter(
			(fact) => fact.type === "career.managerHired" && fact.team === team,
		);
		if (typeof day !== "number" || day < expires) {
			expect([...expired, ...hired]).toEqual([]);
			continue;
		}
		// The vacant club hires in the block where its offer lapses (H1).
		expect(hired).toHaveLength(1);
		expect(game.season()?.dayLog?.day).toBe(day);
		expect(expired).toHaveLength(1);
		const session = game.session();
		for (const state of [session.state, reread(session.state)]) {
			game.restore({ ...session, state });
			expect(game.attempt("career.acceptOffer", { offerId })).toMatchObject({
				ok: false,
				error: { code: "offer-expired" },
			});
		}
		return;
	}
	throw new Error("The season ended before the deadline");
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
});

describe("AI vacancies in the second season with the real formats", () => {
	const team = "Gen.G";
	const firstSeason: Fact[] = [];
	let finished: ReturnType<ReturnType<typeof careerCore>["session"]>;

	// Played apart from the season under test, so each has its own time.
	beforeAll(() => {
		const game = careerCore();
		// A seed whose first vacancy offer lapses with series left that day.
		game.send("career.create", { team, seed: 8 });
		for (const block of delegateTheYear(game)) firstSeason.push(...block);
		finished = game.session();
	}, 180_000);

	it("sacks no AI manager in the first season (D5)", () => {
		const departures = firstSeason.filter(
			({ type }) =>
				type === "career.managerLeft" || type === "career.vacancyOpened",
		);
		expect(departures).toEqual([]);
	});

	it("offers an AI vacancy on the verdict day and lets the user take it mid-season (D6)", () => {
		const game = careerCore();
		game.restore(finished);
		const facts = game.send("career.nextSeason", {});
		const managers = game.session().state.career?.managers;
		for (const block of delegateTheYear(game)) {
			facts.push(...block);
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
			const day = recordedDay(block);
			if (
				typeof day !== "number" ||
				typeof offer.expires !== "number" ||
				typeof offer.offerId !== "string" ||
				typeof offer.team !== "string"
			)
				throw new Error("Missing series day or vacancy deadline");
			const { offerId, expires, team: vacant } = offer;
			expect(offer.offerId).toBe(`offer-${season.year}-${day}-${offer.team}`);
			expect(offer.expires - day).toBeGreaterThanOrEqual(5);
			expect(offer.expires - day).toBeLessThanOrEqual(10);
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
			const back = reread(session.state, facts);
			expect(
				back.career?.managers.find((m) => m.id === manager?.id)?.team,
			).toBeNull();
			expect(back.career?.offers).toEqual(session.state.career?.offers);
			game.restore({ ...session, state: back });
			expect(accept()).toEqual(accepted);
			expect(game.season()?.season?.humanTeam).toBe(offer.team);
			for (const next of delegateTheYear(game))
				if (recordedDay(next) !== undefined) break;
			expect(game.season()?.season?.records.size).toBeGreaterThan(
				season.records.size,
			);

			game.restore({ ...session, state: back });
			checkExpiry(game, { offerId, team: vacant, expires });
			return;
		}
		throw new Error("No mid-season vacancy offer");
	}, 180_000);
});
