import {
	MAX_CONTRACT_YEARS,
	type MarketOutlook,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import type { Fact } from "./career.fixtures";
import {
	answersIn,
	limitsOf,
	type MarketGame,
	playDay,
	sign,
} from "./market.fixtures";
import { effectOf } from "./market-seen";
import {
	quoteOf,
	staffOpeningOf,
	staffOpinionsOf,
	staffOutlookOf,
} from "./market-views.fixtures";
import {
	closeWindows,
	type StaffGame,
	signStaff,
	staffIn,
	staffMarket,
} from "./staff-market.fixtures";

// Plan 29, hiring, U2 to U4 (#1944): whatever happened before, what the
// contract view of the staff says is what the commands then do.

const POSTS = [
	{ role: "headCoach" },
	{ role: "assistantCoach" },
	{ role: "psychologist" },
	{ role: "analyst", slot: 0 },
	{ role: "analyst", slot: 1 },
	{ role: "analyst", slot: 2 },
	{ role: "positionalCoach", position: "mid" },
] as const;
const PEOPLE = ["ana", "cy", "flo", "gus", "ivy", "shoal-sub", "kit", "lou"];

const step = fc.record({
	// Some get enough offers to reach the last round.
	staff: fc.constantFrom(...PEOPLE, "kit", "kit", "ana"),
	/** Whether the club gives what they ask for. */
	pays: fc.boolean(),
	post: fc.constantFrom(...POSTS),
	/** What the form opens on, next to nothing or any other figure. */
	salary: fc.oneof(
		fc.constant("opening" as const),
		fc.constant(1),
		fc.integer({ min: 0, max: 120_000 }),
	),
	years: fc.integer({ min: 1, max: MAX_CONTRACT_YEARS }),
	first: fc.constantFrom(
		"nothing" as const,
		"nothing" as const,
		"close" as const,
		"cheap clause" as const,
		"dear clause" as const,
		"ends" as const,
		"plays" as const,
		"day" as const,
		"sack" as const,
	),
});
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;

function turn(game: StaffGame, { first, staff }: Step) {
	const { transfers } = limitsOf(game, "forge");
	switch (first) {
		case "close":
			return closeWindows(game);
		case "cheap clause":
			return signStaff(game, staff, { buyout: 1_000 });
		case "dear clause":
			return signStaff(game, staff, { buyout: transfers + 1 });
		case "ends":
			return signStaff(game, staff, { untilSeason: 2026 });
		case "plays":
			return sign(game, "shoal-sub", { untilSeason: 2027 });
		case "day":
			return playDay(game);
		case "sack":
			return game.attempt("staff.release", { staff });
	}
}

type Reasons = MarketOutlook["reasons"];
interface Component {
	readonly factor: string;
	readonly weight: number;
	readonly points: number;
}
const componentsIn = (facts: readonly Fact[]) =>
	(facts.find(
		({ type, by }) => type === "market.offerAnswered" && by === "staff",
	)?.components ?? []) as unknown as Component[];
const steps = (components: readonly Component[]) =>
	components.map(({ factor, weight, points }) => ({
		factor,
		weight,
		effect: effectOf(points),
	}));
const withoutMoney = (reasons: readonly { readonly factor: string }[]) =>
	reasons.filter(({ factor }) => factor !== "money");

let game: StaffGame;
let opened: ReturnType<MarketGame["session"]>;
const seen = new Set<string>();
beforeAll(() => {
	game = staffMarket();
	opened = game.session();
});

/** The same error, or none, as the command that `act` sends and undoes. */
function agrees(
	told: object | null | undefined,
	kind: string,
	payload: object,
) {
	const before = game.session();
	const answer = game.attempt(kind, payload);
	game.restore(before);
	expect(told).toEqual(answer.ok ? null : answer.error);
	seen.add(answer.ok ? "done" : answer.error.code);
}

/** The offer once sent does what the views of a moment ago said. */
function answered(
	offer: { readonly staff: string },
	seenReasons: Reasons,
	pays: boolean,
) {
	const facts = game.send("staff.offer", offer);
	const components = componentsIn(facts);
	expect(
		withoutMoney(seenReasons.map(({ estimated: _, ...reason }) => reason)),
	).toEqual(withoutMoney(steps(components)));
	const { answer } = answersIn(facts).at(-1) ?? {};
	seen.add(String(answer));
	const own = staffOpinionsOf(game, offer.staff)?.own;
	if (answer === "accept") {
		expect(own).toBeNull();
		return;
	}
	expect(own?.opinion).toMatchObject({ answer, reasons: steps(components) });
	const { ask } = own?.opinion ?? {};
	if (!own?.met || !pays) return;
	const next = game.attempt("staff.offer", { ...offer, salary: ask });
	// Their figure can be more than the club can pay.
	if (!next.ok) return;
	seen.add(own.met);
	const last = answersIn(next.facts as Fact[]).at(-1)?.answer;
	expect(last).toBe(own.met === "signs" ? "accept" : "interested");
}

it.each([1944, 1945, 1946])(
	"what the view says is what the commands do (%i)",
	async (seed) => {
		await fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 8 }), (all) => {
				game.restore(opened);
				for (const next of all) {
					turn(game, next);
					const { staff, years } = next;
					const isOwn = staffIn(game, staff) === "forge";
					const asked = { staff, ...(!isOwn && { post: next.post }) };
					const { actions } = staffOutlookOf(game, asked) ?? {};
					const offering = actions?.offer ?? actions?.clause ?? actions?.renew;
					agrees(offering?.refusal, "staff.offer", {
						...asked,
						salary: 0,
						years: MAX_CONTRACT_YEARS,
					});
					if (isOwn)
						agrees(actions?.release?.refusal, "staff.release", { staff });
					const opening = staffOpeningOf(game, asked);
					const terms = {
						...asked,
						salary:
							next.salary === "opening"
								? (opening?.terms.salary ?? 0)
								: next.salary,
						years:
							next.salary === "opening" ? (opening?.terms.years ?? 1) : years,
					};
					const { refusal, offer } = quoteOf(game, terms);
					if (offer)
						expect(offer).toMatchObject({
							kind: opening?.kind ?? offer.kind,
							round: opening?.round ?? offer.round,
						});
					if (refusal || !offer?.reasons) continue;
					answered(terms, offer.reasons, next.pays);
				}
			}),
			{ numRuns: 40, seed },
		);
	},
);

it("reaches every answer and refusal", () => {
	expect([...seen].sort()).toEqual([
		"accept",
		"chooses",
		"counter",
		"done",
		"interested",
		"invalid-command",
		"negotiation-over",
		"over-budget",
		"reject",
		"signs",
		"window-closed",
		"wrong-action",
	]);
});
