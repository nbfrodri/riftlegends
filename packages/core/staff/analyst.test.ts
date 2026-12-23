import { STAFF_ATTRIBUTES, staffMember } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { bestAnalyst } from "./analyst";
import { emptyPositions } from "./positions";

const member = (id: string, analysis: number) =>
	staffMember.parse({
		id,
		team: "forge",
		name: id,
		knownRole: { role: "analyst" },
		attributes: {
			...Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, 50])),
			analysis,
		},
		languages: ["en"],
	});

const [ana, bo, cy, coach] = [
	member("ana", 60),
	member("bo", 80),
	member("cy", 80),
	member("coach", 99),
];

test("is the holder of an analyst post with the best rating, the first on a tie", () => {
	const staff = [cy, bo, ana, coach, member("free", 100)];
	const positions = {
		...emptyPositions(),
		headCoach: coach.id,
		analysts: [ana.id, bo.id, cy.id],
	};
	expect(bestAnalyst(positions, staff, "analysis")).toEqual({
		person: "bo",
		rating: 80,
	});
	expect(bestAnalyst(positions, staff, "talentSpotting")).toEqual({
		person: "ana",
		rating: 50,
	});
});

test("is nobody with the posts empty, or held by someone not in the staff", () => {
	expect(bestAnalyst(emptyPositions(), [ana], "analysis")).toBeUndefined();
	const positions = { ...emptyPositions(), analysts: [bo.id] };
	expect(bestAnalyst(positions, [ana], "analysis")).toBeUndefined();
});
