import type {
	StaffId,
	StaffMember,
	StaffPositions,
} from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";

/** Analysis of a team without a head coach or analysts (plan 29, S4). */
const VACANT_QUALITY = 50;

/** How well a staff reads the meta, 0 to 100, and who does it. */
export interface MetaAnalysis {
	readonly quality: number;
	/** Absent with no head coach or analyst. */
	readonly reader?: {
		readonly person: StaffId;
		readonly role: "analyst" | "headCoach";
	};
}

const qualityOf = ({ attributes }: StaffMember) =>
	roundHalfEven(attributes.metaReading + attributes.analysis, 2);

/**
 * The analysis of a team (plan 29, §4): the mean of Meta reading and Analysis
 * of its best analyst or head coach. A tie goes to the analysts, in order.
 */
export function metaAnalysis(
	positions: StaffPositions,
	members: readonly StaffMember[],
): MetaAnalysis {
	const readers = [
		...positions.analysts.map((person) => ({
			person,
			role: "analyst" as const,
		})),
		{ person: positions.headCoach, role: "headCoach" as const },
	];
	let best: MetaAnalysis | undefined;
	for (const { person, role } of readers) {
		const member = members.find(({ id }) => id === person);
		if (!member) continue;
		const quality = qualityOf(member);
		if (!best || quality > best.quality)
			best = { quality, reader: { person: member.id, role } };
	}
	return best ?? { quality: VACANT_QUALITY };
}
