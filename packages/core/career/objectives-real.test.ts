import { beforeAll, describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import type { Career } from "./career";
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

/** The day a block reaches: of its series, or of the market between splits. */
const reachedDay = (block: Fact[]) =>
	recordedDay(block) ??
	block.find(({ type }) => type === "career.dayReached")?.day;

/** The day each part of a year ends on; the first months play the most series. */
const PARTS = [30, 60, 90, 150, 210, Number.POSITIVE_INFINITY];

/**
 * Plays the year of `create`'s career before the tests, one hook per part: a
 * real year is about a minute of CPU, too much for one hook on a busy machine
 * (#1967). `stop` ends it earlier. Returns the blocks, which the hooks fill.
 */
function playedYear(
	create: () => { game: ReturnType<typeof careerCore>; created: Fact[] },
	stop: (block: Fact[]) => boolean = () => false,
) {
	const blocks: Fact[][] = [];
	let year: ReturnType<typeof delegateTheYear>;
	beforeAll(() => {
		const { game, created } = create();
		blocks.push(created);
		year = delegateTheYear(game);
	}, 180_000);
	for (const until of PARTS)
		beforeAll(() => {
			// Not a `for…of`, which would close the year at the end of the part.
			for (let next = year.next(); !next.done; next = year.next()) {
				blocks.push(next.value);
				if (stop(next.value)) year.return();
				if (Number(recordedDay(next.value) ?? 0) >= until) return;
			}
		}, 180_000);
	return blocks;
}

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
		const day = reachedDay(block);
		const hired = block.filter(
			(fact) => fact.type === "career.managerHired" && fact.team === team,
		);
		if (typeof day !== "number" || day < expires) {
			expect([...expired, ...hired]).toEqual([]);
			continue;
		}
		// The vacant club hires in the block where its offer lapses (H1): the
		// first series of the day, whether or not the day has more, or the day
		// itself if it has none.
		expect(hired).toHaveLength(1);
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
	const blocks = playedYear(() => {
		const game = careerCore();
		const created = game.send("career.create", {
			team: "Hanwha Life Esports",
			seed: 21,
		});
		return { game, created };
	});

	it("resolves each LCK split when its last stage ends, and Worlds by its places", () => {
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
		// LCK's Worlds places, the MSI's one included, all come from its season playoffs.
		expect(at("qualify")).toMatchObject({
			block: finished("season-playoffs"),
			met: worlds >= 0,
			qualified: worlds >= 0 ? "worlds" : null,
		});
	});
});

describe("AI vacancies in the second season with the real formats", () => {
	const team = "Gen.G";
	const game = lazy(() => careerCore());

	const firstSeason = playedYear(() => ({
		game: game(),
		created: game().send("career.create", { team, seed: 1 }),
	}));

	it("sacks no AI manager in the first season (D5)", () => {
		const departures = firstSeason
			.flat()
			.filter(
				({ type }) =>
					type === "career.managerLeft" || type === "career.vacancyOpened",
			);
		expect(departures).toEqual([]);
	});

	describe("when the board of an AI club sacks its manager", () => {
		const isOffer = ({ type, kind }: Fact) =>
			type === "career.offerReceived" && kind === "vacancy";
		let managers: Career["managers"] | undefined;
		// Played to the block of the first vacancy, where the tests start.
		const blocks = playedYear(
			() => {
				const created = game().send("career.nextSeason", {});
				managers = game().session().state.career?.managers;
				return { game: game(), created };
			},
			(block) => block.some(isOffer),
		);
		/** The offer, and the career as it was told and as its file gives it back. */
		const vacancy = lazy(() => {
			const block = blocks.at(-1) ?? [];
			const offer = block.find(isOffer);
			if (!offer) throw new Error("No mid-season vacancy offer");
			const season = game().season()?.season;
			if (!season) throw new Error("no season");
			const day = recordedDay(block);
			const { offerId, expires, team: vacant } = offer;
			if (
				typeof day !== "number" ||
				typeof expires !== "number" ||
				typeof offerId !== "string" ||
				typeof vacant !== "string"
			)
				throw new Error("Missing series day or vacancy deadline");
			const session = game().session();
			return {
				block,
				day,
				season,
				session,
				offerId,
				expires,
				vacant,
				manager: managers?.find((m) => m.team === vacant),
				back: lazy(() => reread(session.state, blocks.flat())),
			};
		});

		it("offers the vacancy on the verdict day (D6)", () => {
			const { block, day, season, session, manager, ...offer } = vacancy();
			game().restore(session);
			expect(manager).toBeDefined();
			expect(block).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						type: "career.managerLeft",
						manager: manager?.id,
						team: offer.vacant,
						reason: "sacked",
					}),
					expect.objectContaining({
						type: "career.vacancyOpened",
						team: offer.vacant,
					}),
				]),
			);
			expect(offer.offerId).toBe(`offer-${season.year}-${day}-${offer.vacant}`);
			expect(offer.expires - day).toBeGreaterThanOrEqual(5);
			expect(offer.expires - day).toBeLessThanOrEqual(10);
			expect(game().query("season.overview", {}).day).not.toBeNull();
		});

		it("lets the user take it mid-season, also after reopening the career (D6)", () => {
			const offered = vacancy();
			const { season, session, manager, offerId, vacant } = offered;
			const back = offered.back();
			const accept = () => {
				if (season.pending)
					game().send("season.simulateSeries", { series: season.pending });
				return game().send("career.acceptOffer", { offerId });
			};
			game().restore(session);
			const accepted = accept();
			expect(accepted[0]).toMatchObject({
				type: "career.offerAccepted",
				from: team,
				to: vacant,
			});
			expect(
				back.career?.managers.find((m) => m.id === manager?.id)?.team,
			).toBeNull();
			expect(back.career?.offers).toEqual(session.state.career?.offers);
			game().restore({ ...session, state: back });
			expect(accept()).toEqual(accepted);
			expect(game().season()?.season?.humanTeam).toBe(vacant);
			for (const next of delegateTheYear(game()))
				if (recordedDay(next) !== undefined) break;
			expect(game().season()?.season?.records.size).toBeGreaterThan(
				season.records.size,
			);
		}, 180_000);

		it("lets it lapse on its deadline, when the club hires (D6)", () => {
			const { session, back, offerId, vacant, expires } = vacancy();
			game().restore({ ...session, state: back() });
			checkExpiry(game(), { offerId, team: vacant, expires });
		}, 180_000);
	});
});
