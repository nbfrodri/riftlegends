import type {
	ContentDatabase,
	DraftAdvice,
	DraftView,
} from "@rift-legends/contracts";
import { careerSession } from "./career-session";
import { expect, test } from "./fixtures";

test.use({ appEnv: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" } });

test("T1, T8: the career bridge keeps the assistant of the series after promotion", async ({
	electronApp,
}) => {
	await electronApp.firstWindow();
	const game = await careerSession(electronApp);
	const team = "Gen.G";
	await game.send("career.create", {
		team,
		content: "real",
		seed: 5,
		name: "Draft",
		ironman: false,
	});
	let series: string | undefined;
	while (!series) {
		const { day } = await game.query<{ day: number }>("season.overview");
		const facts = await game.send("season.playDay", { day });
		series = facts.find((f) => f.type === "competition.seriesPending")?.series;
	}
	await game.send("season.playSeries", { series });
	for (;;) {
		const { turn } = await game.query<DraftView>("draft.view");
		if (!turn) throw new Error("no draft");
		if (turn.team === team && turn.action === "ban") break;
		await game.send("draft.ai", turn.team === team ? { coach: true } : {});
	}
	const { staff } = await game.query<ContentDatabase>("content.database");
	const person = staff?.positions[team]?.assistantCoach;
	const helper = staff?.members.find(({ id }) => id === person);
	if (!helper) throw new Error("no assistant");
	const advice = await game.query<DraftAdvice>("draft.advice");
	expect(advice.assistant).toEqual({
		name: helper.name,
		level: helper.levels.assistantCoach,
	});
	expect(advice.options).toHaveLength(3);
	await game.send("staff.assign", {
		team,
		post: { role: "headCoach" },
		person,
	});
	expect(await game.query<DraftAdvice>("draft.advice")).toEqual(advice);
});
