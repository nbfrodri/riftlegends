import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";

const SIDES = ["blue", "red"] as const;
/** Causes in the order the note names them. */
const CAUSES = [
	"composure",
	"experience",
	"resilience",
	"focus",
	"communication",
] as const;

/**
 * Who felt the pressure in a contest (plan 08, P9; #767, #768): the living
 * players whose mental or communication took the most, grouped by cause. As
 * in the numbers note, the side with more comes first, so "their" is that
 * one, and the other team follows in its own sentence.
 */
export function StruggleNote({
	event,
}: {
	event: Pick<MatchEvent, "side" | "struggled">;
}) {
	const { t, i18n } = useTranslation();
	const { struggled } = event;
	if (!struggled) return null;
	const list = new Intl.ListFormat(i18n.language);
	const phrase = (side: Side) =>
		list.format(
			CAUSES.flatMap((cause) => {
				const roles = struggled[side]
					.filter((item) => item.cause === cause)
					.map(({ role }) => role as Role);
				if (roles.length === 0) return [];
				return [
					t(`draft.match.struggled.${cause}`, {
						count: roles.length,
						roles: list.format(
							roles.map((role) =>
								t("draft.match.numbers.of", {
									role: t(`draft.match.numbers.role.${role}`),
								}),
							),
						),
					}),
				];
			}),
		);
	const count = (side: Side) => struggled[side].length;
	const [first, second] = [...SIDES].sort(
		(a, b) => count(b) - count(a) || (a === event.side ? -1 : 1),
	) as [Side, Side];
	const lead = phrase(first);
	return (
		<p className="text-muted">
			{t("draft.match.struggled.lead", {
				struggled:
					lead.charAt(0).toLocaleUpperCase(i18n.language) + lead.slice(1),
			})}
			{count(second) > 0 && (
				<> {t("draft.match.struggled.rivals", { struggled: phrase(second) })}</>
			)}
		</p>
	);
}
