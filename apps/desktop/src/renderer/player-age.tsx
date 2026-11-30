import { ageOn } from "@rift-legends/contracts/age";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { gameDate } from "./game-date";

/** The age on the game date, or undefined when the birth date is unknown. */
export const playerAge = (birthDate?: string) => ageOn(birthDate, gameDate);

/**
 * A player's age as a number, `~` before it when only the birth year is
 * known; a dash with an «Age unknown» tooltip without a date.
 */
export function PlayerAge({
	birthDate,
	withUnit = false,
}: {
	birthDate?: string | undefined;
	/** «31 years» instead of «31». */
	withUnit?: boolean;
}) {
	const { t } = useTranslation();
	const age = playerAge(birthDate);
	if (age === undefined) {
		const label = t("database.age.unknown");
		return (
			<Tooltip content={label}>
				<span role="img" aria-label={label}>
					—
				</span>
			</Tooltip>
		);
	}
	const shown = birthDate?.length === 4 ? `~${age}` : String(age);
	return (
		<span>{withUnit ? t("database.age.years", { age: shown }) : shown}</span>
	);
}
