import type { DecisionFactor } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { wordsFor } from "./commands";
import type { Club, ContractFile, Reason, StaffSubject } from "./contract-data";
import { postIn, postName } from "./posts";

// Why each of the six things is for or against (plan 17, F1; #1885), in a
// sentence. The core says which way; here it only takes words.

const goes = <T>(effect: number, [up, even, down]: readonly [T, T, T]): T =>
	effect > 0 ? up : effect < 0 ? down : even;

type Why = (
	reason: Reason,
	file: ContractFile,
	club: Club,
	t: Translate,
) => string;

const money: Why = ({ effect }, { whose, matter }, _, t) => {
	if (matter?.kind === "offer")
		return t(
			goes(effect, [
				"contract.why.money.offerUp",
				"contract.why.money.offerEven",
				"contract.why.money.offerDown",
			] as const),
		);
	return whose === "free"
		? t("contract.why.money.offer")
		: t(
				goes(effect, [
					"contract.why.money.up",
					"contract.why.money.even",
					"contract.why.money.down",
				] as const),
			);
};

/** What a club plays for, from the least to the most. */
const GOALS = [null, "international", "title"] as const;

const ambition: Why = (
	{ effect },
	{ whose, person, matter },
	{ name, outlook },
	t,
) => {
	const asks = matter?.kind === "request";
	if (asks && matter.ignoredAmbition) return t("contract.why.ambition.loyal");
	if (whose === "own" && !asks)
		return t("contract.why.ambition.own", wordsFor(person));
	if (whose === "free" || asks)
		return t(
			effect < 0
				? "contract.why.ambition.freeDown"
				: "contract.why.ambition.freeUp",
			{ club: name },
		);
	const aim = (club: typeof outlook.now) => GOALS.indexOf(club?.goal ?? null);
	const further = aim(outlook.here) - aim(outlook.now);
	if (effect === 0)
		return t(
			further === 0
				? "contract.why.ambition.even"
				: "contract.why.ambition.balanced",
		);
	const [better, worse] =
		effect > 0 ? [name, person.teamName] : [person.teamName, name];
	// The one he likes more can play for less and still be the stronger.
	return t(
		effect * further > 0
			? "contract.why.ambition.more"
			: "contract.why.ambition.stronger",
		{ better, worse },
	);
};

/** The best of the others of his position in the user's club, if any. */
export function aheadOf({ person, rows }: ContractFile, { outlook }: Club) {
	const rival = rows.find(({ id }) => id === outlook.here.rival);
	return { rival, isAhead: rival !== undefined && rival.level > person.level };
}

/** Another club's offer for a player of the user's. */
const isReceived = ({ matter }: ContractFile) =>
	matter?.kind === "offer" && matter.received;

/** The post offered, next to the one they have or are known for. */
function post(
	{ effect }: Reason,
	file: ContractFile,
	person: StaffSubject,
	t: Translate,
) {
	const { held, knownRole, team } = person;
	const offered = postIn(file, person);
	const [here, theirs] = [offered, held ?? knownRole].map((one) =>
		postName(one as typeof offered, t),
	);
	if (file.whose === "own" && !held)
		return t("contract.why.post.none", { post: here });
	if (here === theirs)
		return team === null
			? t("contract.why.post.known", { post: here })
			: t("contract.why.post.same", { post: here });
	return t(
		goes(effect, [
			"contract.why.post.up",
			"contract.why.post.even",
			"contract.why.post.down",
		] as const),
		{ here, theirs },
	);
}

/** By level, as it counts for him: who starts is another matter (#1705). */
const minutes: Why = (reason, file, club, t) => {
	if (file.person.kind === "staff") return post(reason, file, file.person, t);
	const { rival, isAhead } = aheadOf(file, club);
	const own = file.whose === "own";
	if (!rival || !isAhead)
		return isReceived(file)
			? t("contract.why.minutes.bestAt", { club: club.name })
			: t(own ? "contract.why.minutes.ownBest" : "contract.why.minutes.best");
	return t("contract.why.minutes.below", { rival: rival.handle });
};

const home: Why = (_, { whose, person }, { outlook }, t) => {
	const { place } = outlook.here;
	const who = wordsFor(person);
	if (whose !== "own") return t(`contract.why.home.${place}`, who);
	return t(
		place === "home"
			? "contract.why.home.ownHome"
			: "contract.why.home.ownAway",
		who,
	);
};

const loyalty: Why = ({ effect }, file, { outlook }, t) => {
	const { whose, person } = file;
	if (!outlook.now) return t("contract.why.loyalty.free");
	const { seasons, countedSeasons } = outlook.now;
	// What ties him to his club weighs the other way in what another offers.
	const upset = isReceived(file) ? effect > 0 : whose === "own" && effect < 0;
	if (upset) return t("contract.why.loyalty.upset");
	if (seasons > 0) {
		const years = t("contract.why.loyalty.years", {
			count: seasons,
			club: person.teamName,
		});
		return seasons > countedSeasons
			? `${years} ${t("contract.why.loyalty.counted", { counted: countedSeasons })}`
			: years;
	}
	return t(
		effect === 0 ? "contract.why.loyalty.new" : "contract.why.loyalty.pleased",
	);
};

const stability: Why = ({ effect }, { matter, season }, { outlook }, t) => {
	const prefers = t(`contract.why.stability.${outlook.prefers}`);
	if (matter?.kind === "offer") {
		const year = season + matter.years - 1;
		return `${t("contract.why.stability.offer", { year })} ${prefers}`;
	}
	return effect === 0
		? prefers
		: `${t("contract.why.stability.ends")} ${prefers}`;
};

const WHY: Record<DecisionFactor, Why> = {
	money,
	ambition,
	minutes,
	home,
	loyalty,
	stability,
};

export const whyText = (reason: Reason, file: ContractFile, t: Translate) =>
	file.club
		? WHY[reason.factor](reason, file, file.club, t)
		: t("contract.why.noClub");

/** Nobody published what kind of person he is. */
export const isGuessed = ({ person }: ContractFile) =>
	person.kind === "player" &&
	(person.estimated?.includes("personality") ?? false);

/** The staff has no minutes to play: a post takes their place. */
export const factorName = (
	{ factor }: Pick<Reason, "factor">,
	{ person }: ContractFile,
	t: Translate,
) =>
	factor === "minutes"
		? t("contract.factor.minutes", wordsFor(person))
		: t(`contract.factor.${factor}`);

const guessKey = ({ factor }: Reason, { whose }: ContractFile) =>
	factor === "money" || factor === "loyalty"
		? (`contract.guess.${factor}` as const)
		: whose === "free"
			? "contract.guess.age"
			: "contract.guess.stability";

/** What in it is a guess, a sentence each. */
export function guessTexts(reason: Reason, file: ContractFile, t: Translate) {
	const isDouble = doubleText(reason, file, t) !== undefined;
	return [
		...(reason.estimated ? [t(guessKey(reason, file))] : []),
		...(isDouble && isGuessed(file) ? [t("contract.guess.personality")] : []),
	].map((why) => `* ${t("draft.board.estimated")}: ${why}`);
}

/** With nothing on the table, the money and the years are still to be said. */
const isOpen = ({ factor }: Reason, { whose, club, matter }: ContractFile) =>
	club !== null &&
	matter === undefined &&
	whose === "free" &&
	(factor === "money" || factor === "stability");

/** «En contra» and «bastante»; without a club of the user's, nothing. */
export function effectWords(reason: Reason, file: ContractFile, t: Translate) {
	if (!file.club) return null;
	const { effect } = reason;
	if (effect === 0)
		return {
			way: t(isOpen(reason, file) ? "contract.depends" : "contract.even"),
			much: null,
		};
	return {
		way: t(effect > 0 ? "contract.for" : "contract.against"),
		much: t(`contract.much.${Math.abs(effect) as 1 | 2 | 3}`),
	};
}

/** «Es leal: esto le importa el doble», of what he minds more. */
export const doubleText = (
	{ weight }: Reason,
	{ person }: ContractFile,
	t: Translate,
) => {
	if (person.kind === "staff") return undefined;
	const { personality } = person.market;
	return weight > 1 && personality !== "balanced"
		? t(`contract.double.${personality}`)
		: undefined;
};
