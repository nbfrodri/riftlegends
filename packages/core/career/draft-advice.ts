import type { StaffMember } from "@rift-legends/contracts";
import { regionStylesSchema } from "@rift-legends/contracts/region-styles";
import type { SeasonSession } from "../competition/handlers";
import styles from "../content/real/region-styles.json";
import { viewAdvice } from "../draft/advice";
import { idiv } from "../math/int";
import { metaAnalysis } from "../meta/analysis";
import { metaReading, readTiers } from "../meta/reading";
import { regionStyleFor } from "../meta/region-style";
import { positionLevel } from "../staff/level";
import type { Career } from "./career";

const regions = regionStylesSchema.parse(styles);

type Human = NonNullable<SeasonSession["human"]>;

/** Mean on the coach's 0–50 scale, keeping the exact cuts of difficultyOf. */
export const assistantRating = ({
	preparation,
	liveReading,
	poolManagement,
}: StaffMember["attributes"]) =>
	idiv(preparation + liveReading + poolManagement, 3 * 2);

export function careerAdvice(career: Career, human: Human) {
	const { team, meta } = career;
	const { season } = career.season;
	const posts = human.staffPositions;
	if (!posts?.assistantCoach || human.assistantAway || !season)
		return viewAdvice(human.state, null);
	const staff = season.content.match.staff ?? [];
	const assistant = staff.find((member) => member.id === posts.assistantCoach);
	if (!assistant) return viewAdvice(human.state, null);

	const { champions } = season.content.content;
	const league = season.graph.teams.get(team)?.competition;
	const reading = metaReading(
		{
			careerSeed: career.seed,
			team,
			style: regionStyleFor(
				career.set === "real" ? regions : undefined,
				league,
			),
			analysis: metaAnalysis(posts, staff).quality,
			// Patch zero is fully known from day one (#997).
			practice: 0,
		},
		{ current: meta },
		champions,
	);
	return viewAdvice(human.state, {
		assistant: {
			name: assistant.name,
			level: positionLevel(assistant.attributes, "assistantCoach"),
		},
		rating: assistantRating(assistant.attributes),
		tiers: readTiers(reading, champions),
	});
}
