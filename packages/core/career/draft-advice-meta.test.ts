import { regionStylesSchema } from "@rift-legends/contracts/region-styles";
import { beforeAll, describe, expect, it } from "vitest";
import styles from "../content/real/region-styles.json";
import { userCoachSettings } from "../draft/ai-decision";
import { metaAnalysis } from "../meta/analysis";
import { regionStyleFor } from "../meta/region-style";
import { careerCore, draftTurn, playToTheEnd, reread } from "./career.fixtures";
import { assistantRating } from "./draft-advice";
import {
	type AdviceGame,
	ask,
	decisionAt,
	reach,
	startSeries,
	UNREADING_STAFF,
} from "./draft-advice.fixtures";
import { teamPositions } from "./staff";
import { staffedCareer } from "./staff.fixtures";

// How the staff's reading of the meta reaches the advice: the region's style
// with the real content, and the same reading season after season (plan 18).

const careerOf = (game: AdviceGame) => {
	const { career } = game.session().state;
	if (!career?.season.season) throw new Error("no career");
	return { ...career, running: career.season.season };
};

type Decided = ReturnType<typeof decisionAt>;

/** What the advice shows of `read`: its choice explained, and the next two. */
function shown({ read }: Decided) {
	if (!read) throw new Error("no decision");
	const { champion, components, total, alternatives } = read.decision;
	return {
		first: { champion, components, total },
		others: alternatives.slice(0, 2).map((option) => option.champion),
	};
}

function advised(game: AdviceGame) {
	const [first, ...others] = ask(game).options;
	if (!first) throw new Error("no advice");
	const { champion, components, total } = first;
	return {
		first: { champion, components, total },
		others: others.map((option) => option.champion),
	};
}

describe("the meta reading behind the advice, with the real content", () => {
	const team = "T1";
	const game = careerCore();
	beforeAll(() => {
		game.send("career.create", { team, content: "real", seed: 5 });
		startSeries(game);
	});

	it("follows the style of the team's region", () => {
		const career = careerOf(game);
		const state = career.season.human?.state;
		const staff = career.running.content.match.staff ?? [];
		const posts = teamPositions(career, team);
		const helper = staff.find(({ id }) => id === posts.assistantCoach);
		const coach = state?.config && userCoachSettings(state, state.config, team);
		if (!helper || !coach) throw new Error("no assistant or coach");
		const settings = {
			personality: coach.personality,
			coachRating: assistantRating(helper.attributes),
		};
		const analysis = metaAnalysis(posts, staff).quality;
		const style = regionStyleFor(regionStylesSchema.parse(styles), "LCK");
		const regional = [];
		const neutral = [];
		// Its first three bans and its first pick: the style shows in some.
		for (const action of ["ban", "ban", "ban", "pick"] as const) {
			reach(game, action, team);
			const read = shown(decisionAt(game, { analysis, style }, settings));
			expect(advised(game)).toEqual(read);
			regional.push(read);
			neutral.push(shown(decisionAt(game, { analysis }, settings)));
			draftTurn(game, team);
		}
		expect(regional).not.toEqual(neutral);
	});
});

describe("the meta reading behind the advice, in the second season", () => {
	const { game } = staffedCareer(UNREADING_STAFF);
	beforeAll(() => {
		playToTheEnd(game, "forge");
		game.send("career.nextSeason", {});
		startSeries(game);
	});

	it("is the first season's without a patch (M21), also reopened", () => {
		reach(game, "ban");
		const { seed } = careerOf(game).running;
		expect(seed).not.toBe(5);
		const kept = decisionAt(game, { careerSeed: 5 });
		const redrawn = decisionAt(game, { careerSeed: seed });
		expect(shown(kept)).not.toEqual(shown(redrawn));
		expect(advised(game)).toEqual(shown(kept));
		const session = game.session();
		game.restore({ ...session, state: reread(session.state) });
		expect(advised(game)).toEqual(shown(kept));
	});
});
