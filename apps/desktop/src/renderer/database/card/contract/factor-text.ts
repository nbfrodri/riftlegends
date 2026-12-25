import type { DecisionFactor } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { Club, ContractFile, Reason } from "./contract-data";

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

const money: Why = ({ effect }, { whose }, _, t) =>
	whose === "free"
		? t("contract.why.money.offer")
		: t(
				goes(effect, [
					"contract.why.money.up",
					"contract.why.money.even",
					"contract.why.money.down",
				] as const),
			);

/** What a club plays for, from the least to the most. */
const GOALS = [null, "international", "title"] as const;

const ambition: Why = ({ effect }, { whose, player }, { name, outlook }, t) => {
	if (whose === "own") return t("contract.why.ambition.own");
	if (whose === "free")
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
		effect > 0 ? [name, player.teamName] : [player.teamName, name];
	// The one he likes more can play for less and still be the stronger.
	return t(
		effect * further > 0
			? "contract.why.ambition.more"
			: "contract.why.ambition.stronger",
		{ better, worse },
	);
};

/** Who is ahead of him in the user's club, if anybody is. */
export function aheadOf({ player, rows }: ContractFile, { outlook }: Club) {
	const rival = rows.find(({ id }) => id === outlook.here.rival);
	return { rival, isAhead: rival !== undefined && rival.level > player.level };
}

const minutes: Why = (_, file, club, t) => {
	const { rival, isAhead } = aheadOf(file, club);
	const own = file.whose === "own";
	if (!rival || !isAhead)
		return t(
			own ? "contract.why.minutes.ownStarter" : "contract.why.minutes.starter",
		);
	return t(own ? "contract.why.minutes.ownSub" : "contract.why.minutes.sub", {
		rival: rival.handle,
	});
};

const home: Why = (_, { whose }, { outlook }, t) => {
	const { place } = outlook.here;
	if (whose !== "own") return t(`contract.why.home.${place}`);
	return t(
		place === "home"
			? "contract.why.home.ownHome"
			: "contract.why.home.ownAway",
	);
};

const loyalty: Why = ({ effect }, { whose, player }, { outlook }, t) => {
	const seasons = outlook.now?.seasons;
	if (seasons === undefined) return t("contract.why.loyalty.free");
	if (whose === "own" && effect < 0) return t("contract.why.loyalty.upset");
	if (seasons > 0)
		return t("contract.why.loyalty.years", {
			count: seasons,
			club: player.teamName,
		});
	return t(
		effect === 0 ? "contract.why.loyalty.new" : "contract.why.loyalty.pleased",
	);
};

const stability: Why = ({ effect }, _, { outlook }, t) => {
	const prefers = t(`contract.why.stability.${outlook.prefers}`);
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

/** What in it is a guess; only these can be. */
export function guessText(
	{ factor, estimated }: Reason,
	{ whose }: ContractFile,
	t: Translate,
) {
	if (!estimated) return null;
	const why =
		factor === "money" || factor === "loyalty"
			? t(`contract.guess.${factor}`)
			: t(whose === "free" ? "contract.guess.age" : "contract.guess.stability");
	return `* ${t("draft.board.estimated")}: ${why}`;
}

/** With nothing on the table, the money and the years are still to be said. */
const isOpen = ({ factor }: Reason, { whose, club }: ContractFile) =>
	club !== null &&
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

/** «Es leal: esto le importa el doble.», of what he minds more. */
export const doubleText = (
	{ weight }: Reason,
	{ player }: ContractFile,
	t: Translate,
) => {
	const { personality } = player.market;
	return weight > 1 && personality !== "balanced"
		? t(`contract.double.${personality}`)
		: undefined;
};
