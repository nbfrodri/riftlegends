import type { DrawView } from "@rift-legends/contracts";
import type { useTranslation } from "react-i18next";
import type { CeremonyRule } from "./ceremony-model";

// The words of a draw ceremony: the rule in the header, the name of each pot
// or tier, and what a step says. Groups are drawn from pots, and so is round 1
// of the Worlds Swiss (#717); the other brackets, from tiers.

type TFunction = ReturnType<typeof useTranslation>["t"];
type Origin = DrawView["origins"][number];

/** «Bombo 1», «Nivel 1» or the Swiss record every team of the tier shares («3-0»). */
export function originName(t: TFunction, pots: boolean, origin: Origin) {
	if (pots) return t("competition.ceremony.pot", { n: origin.number });
	return origin.record
		? t("competition.ceremony.record", origin.record)
		: t("competition.ceremony.tier", { n: origin.number });
}

/** The rule of the draw in one line. */
export function ruleText(t: TFunction, draw: DrawView, pots: boolean) {
	const { rule } = draw;
	if ("avoidSameLeague" in rule)
		return t(
			rule.avoidSameLeague
				? "competition.ceremony.rule.potsLeague"
				: "competition.ceremony.rule.pots",
		);
	const tier = (n: number) => {
		const origin = draw.origins.find(({ number }) => number === n);
		return origin?.record ? t("competition.ceremony.record", origin.record) : n;
	};
	const summary = rule.meet.length
		? t(`competition.ceremony.summary.${pots ? "pots" : "tiers"}`, {
				rules: rule.meet
					.map(([a, b]) =>
						t("competition.ceremony.tierMatchup", { a: tier(a), b: tier(b) }),
					)
					.join(", "),
			})
		: t("competition.ceremony.rule.free");
	return [
		summary,
		...rule.avoid.map((avoid) => t(`competition.ceremony.avoid.${avoid}`)),
	].join(". ");
}

export const reasonText = (t: TFunction, rule: CeremonyRule) =>
	t(`competition.draw.relaxed.${rule}`);

const lowerFirst = (text: string) =>
	text.charAt(0).toLocaleLowerCase() + text.slice(1);

/** «Bombo 2: G2 Esports, al grupo B». */
export function stepText(
	t: TFunction,
	draw: DrawView,
	{
		origin,
		team,
		destination,
	}: { origin: string; team: string; destination: string },
) {
	return t(`competition.ceremony.step.${draw.kind}`, {
		origin,
		team,
		destination,
		destinationLower: lowerFirst(destination),
	});
}

/** Where the ball on the stage goes: «Al grupo A». */
export const stageTo = (t: TFunction, draw: DrawView, destination: string) =>
	t(`competition.ceremony.stage.to.${draw.kind}`, {
		destination,
		destinationLower: lowerFirst(destination),
	});
