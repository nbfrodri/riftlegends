import type { KeptMessage } from "@rift-legends/contracts";
import { askerOf } from "../dilemmas/catalogue";
import type { NewsFact } from "../news/read";
import type { MailRow } from "./threads";

// What each message of the mail to read says, from its facts (plan 56, step 2;
// #2122): ids and figures, and how it ended.

type FactOf<T extends NewsFact["type"]> = Extract<NewsFact, { type: T }>;
type Told<K extends KeptMessage["kind"]> = Omit<
	Extract<KeptMessage, { kind: K }>,
	"kind" | "id" | "position" | "news" | "team" | "year" | "day"
>;
/** The facts of one matter that this build can read, in order. */
type Facts = readonly NewsFact[];

const factIn = <T extends NewsFact["type"]>(facts: Facts, type: T) =>
	facts.find((fact): fact is FactOf<T> => fact.type === type);

const hasLeft = (end: NewsFact) =>
	end.type === "career.offerAccepted" || end.type === "career.sacked";

const answerIn = (end: NewsFact) =>
	end.type === "market.offerAnswered" ? end : undefined;

type OfferOutcome = Told<"offers">["offers"][number]["outcome"];

/** How an offer for one of the user's players ended. */
function offerOutcome(end: NewsFact): OfferOutcome {
	if (hasLeft(end)) return "left";
	const { by, answer } = answerIn(end) ?? {};
	if (answer === "expired" || answer === "withdrawn") return answer;
	if (by === "club") return "refused";
	return answer === "accept" ? "sold" : "stayed";
}

function toldOffers(matters: readonly Facts[]): Told<"offers"> | null {
	const offers = matters.flatMap((facts) => {
		const made = factIn(facts, "market.offerMade");
		const end = facts.at(-1);
		return made?.player !== undefined && end && end !== made
			? [{ made, player: made.player, outcome: offerOutcome(end) }]
			: [];
	});
	const isSale = ({ outcome }: (typeof offers)[number]) => outcome === "sold";
	const [first, ...others] = offers.sort(
		(a, b) => Number(isSale(b)) - Number(isSale(a)) || b.made.fee - a.made.fee,
	);
	if (!first) return null;
	return {
		player: first.player,
		offers: [first, ...others].map(({ made, outcome }) => ({
			club: made.from,
			fee: made.fee,
			clause: made.kind === "buyout",
			outcome,
		})),
	};
}

/** How a talk ended; if they asked for more, nobody went on with it. */
function talkOutcome(end: NewsFact): Told<"talks">["outcome"] {
	if (hasLeft(end)) return "left";
	const answer = answerIn(end)?.answer;
	if (answer === "accept") return "signed";
	if (answer === "withdrawn") return answer;
	return answer === "reject" ? "refused" : "expired";
}

function toldTalks([facts = []]: readonly Facts[]) {
	const made = factIn(facts, "market.offerMade");
	const end = facts.at(-1);
	if (!made || !end || end === made) return null;
	const { to: club, fee, salary, player, staff } = made;
	const told = { club, fee, salary, outcome: talkOutcome(end) };
	if (player !== undefined) return { ...told, player };
	return staff === undefined ? null : { ...told, staff };
}

const REQUEST_ENDS = {
	accept: "met",
	reject: "refused",
	expired: "expired",
	withdrawn: "withdrawn",
} as const;

function toldRequests(matters: readonly Facts[]): Told<"requests"> | null {
	const asked = matters.flatMap((facts) => {
		const request = factIn(facts, "player.requested");
		const end = facts.at(-1);
		if (!request || !end || end === request) return [];
		const outcome =
			end.type === "player.requestResolved"
				? REQUEST_ENDS[end.answer]
				: ("left" as const);
		return [{ asks: request.kind, player: request.player, outcome }];
	});
	const [first] = asked;
	return first
		? {
				asks: first.asks,
				players: asked.map(({ player, outcome }) => ({ player, outcome })),
			}
		: null;
}

function toldBench([facts = []]: readonly Facts[]): Told<"bench"> | null {
	const received = factIn(facts, "career.offerReceived");
	const end = facts.at(-1);
	if (!received || !end || end === received) return null;
	const outcome =
		end.type === "career.offerAccepted"
			? "accepted"
			: end.type === "career.offerDeclined"
				? "declined"
				: "expired";
	return { club: received.team, outcome };
}

function toldObjective([
	facts = [],
]: readonly Facts[]): Told<"objective"> | null {
	const verdict = factIn(facts, "career.objectiveResolved");
	const set = factIn(facts, "career.objectivesSet");
	const objective = set?.objectives.find(({ id }) => id === verdict?.objective);
	if (!verdict || !objective) return null;
	const { met, placement, qualified } = verdict;
	const { target } = factIn(facts, "career.objectiveChanged") ?? {};
	return {
		objective:
			target && objective.kind === "placement"
				? { ...objective, target }
				: objective,
		met,
		...(placement !== undefined && { placement }),
		...(qualified !== undefined && { qualified }),
	};
}

function toldPoached([facts = []]: readonly Facts[]): Told<"poached"> | null {
	const signed = factIn(facts, "staff.signed");
	return signed
		? { staff: signed.person, club: signed.to, fee: signed.fee }
		: null;
}

function toldEnding(matters: readonly Facts[]): Told<"ending"> | null {
	const ended = matters.flatMap(
		(facts) => factIn(facts, "contract.expired") ?? [],
	);
	return ended.length
		? {
				over: true,
				players: ended.flatMap(({ player }) => player ?? []),
				staff: ended.flatMap(({ staff }) => staff ?? []),
			}
		: null;
}

function toldDilemma([facts = []]: readonly Facts[]): Told<"dilemma"> | null {
	const opened = factIn(facts, "dilemma.opened");
	const end = facts.at(-1);
	const asker = opened && askerOf(opened.situation);
	if (!asker || !end || end === opened) return null;
	const { situation, text, about, figures, objective } = opened;
	const chosen = end.type === "dilemma.answered" ? end.option : null;
	const option = opened.options.find(({ id }) => id === chosen) ?? null;
	const outcome = () => {
		if (hasLeft(end)) return "left";
		if (end.type === "dilemma.settled") return "void";
		return option === null ? "silent" : "answered";
	};
	return {
		...{ situation, asker, text, about, option, outcome: outcome() },
		...(figures && { figures }),
		...(objective !== undefined && { objective }),
	};
}

function toldSearch([facts = []]: readonly Facts[]): Told<"search"> | null {
	const started = factIn(facts, "search.started");
	const end = facts.at(-1);
	if (!started || !end || end === started) return null;
	const { person: staff, until, need } = started;
	const told = { staff, until, role: need.role, players: [] };
	if (end.type !== "search.finished") return { ...told, outcome: "left" };
	const { found } = end;
	if ("closed" in found) return { ...told, outcome: "seasonEnded" };
	if ("limit" in found) return { ...told, outcome: "nobody" };
	const players = found.candidates.map(({ player }) => player);
	return { ...told, players, outcome: "found" };
}

const TOLD = {
	offers: toldOffers,
	talks: toldTalks,
	requests: toldRequests,
	bench: toldBench,
	objective: toldObjective,
	poached: toldPoached,
	ending: toldEnding,
	dilemma: toldDilemma,
	search: toldSearch,
};

/** The message of a row; none if its facts are not ones this build writes. */
export function messageOf(
	{ facts, kind, ...row }: MailRow,
	facted: ReadonlyMap<number, NewsFact>,
): KeptMessage[] {
	const matters = facts
		// What it lost could be how it ended: that matter is not told (G3).
		.filter((positions) => positions.every((at) => facted.has(at)))
		.map((positions) => positions.flatMap((at) => facted.get(at) ?? []));
	const told = TOLD[kind](matters);
	return told ? [{ ...row, kind, ...told } as KeptMessage] : [];
}
