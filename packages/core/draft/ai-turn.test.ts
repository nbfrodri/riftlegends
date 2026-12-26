import {
	type AiContent,
	CONTRACT_VERSION,
	draftView,
	PERSONALITIES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fictionalContent } from "../ai/fixtures/content";
import { fictionalMatchContent } from "../match/fixtures/content";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { type Fact, openSession, type Session } from "../server/dispatcher";
import type { DraftCommand } from "../test/envelopes";
import { sideChoices } from "../test/take-sides";
import { draftDispatcher, draftStateWith } from "./index";
import type { SeriesState } from "./series";
import { viewDraft } from "./view";

const POOL = fictionalContent.champions.map((c) => c.id);
type Ai = { personality: string; coachRating?: number; difficulty?: string };

const session = () =>
	openSession<SeriesState>(
		1,
		draftStateWith(fictionalContent, fictionalMatchContent),
	);

const send = (s: Session<SeriesState>, kind: string, payload: object) =>
	draftDispatcher.handle(s, {
		v: CONTRACT_VERSION,
		kind,
		sessionId: 1,
		expectedPosition: s.position,
		payload,
	} as DraftCommand);

const started = (
	ai: [Ai | "coach" | null, Ai | "coach" | null],
	extra: object = {},
): Session<SeriesState> => {
	const result = send(session(), "series.start", {
		teams: ["forge", "shoal"],
		format: "bo1",
		fearless: "hard",
		timer: false,
		pool: POOL,
		seed: 11,
		ai,
		...extra,
	});
	if (!result.response.ok) throw new Error(JSON.stringify(result.response));
	return result.session;
};

/** Lets the AI play every turn and simulates each game. */
const playOut = (start: Session<SeriesState>) => {
	let s = start;
	const facts: Fact[] = [];
	for (let guard = 0; guard < 400 && s.state.phase !== "over"; guard++) {
		const kind = s.state.phase === "result" ? "match.play" : "draft.ai";
		const result = send(s, kind, {});
		if (!result.response.ok) {
			throw new Error(
				`${kind} rejected: ${JSON.stringify(result.response.error)}`,
			);
		}
		facts.push(...result.response.facts);
		s = result.session;
	}
	return { session: s, facts };
};

it("C2: finishes every hard fearless Bo5 between packaged coaches with legal picks", async () => {
	const teams = fictionalMatchContent.teams;
	let reachedDecider = false;
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 0xffffffff }),
			fc.integer({ min: 0, max: teams.length - 1 }),
			fc.integer({ min: 1, max: teams.length - 1 }),
			(root, first, offset) => {
				const second = (first + offset) % teams.length;
				const a = teams[first];
				const b = teams[second];
				if (!a || !b) throw new Error("Missing team");
				const { facts, session: end } = playOut(
					started(["coach", "coach"], {
						teams: [a.id, b.id],
						format: "bo5",
						seed: deriveSeed(root, SCOPES.draft, first, second),
					}),
				);
				expect(end.state.phase).toBe("over");
				expect(end.state.wins).toContain(3);
				expect(facts.at(-1)?.type).toBe("series.finished");
				const played = facts.filter((fact) => fact.type === "game.finished");
				const picks = facts.filter((fact) => fact.type === "draft.picked");
				expect(picks).toHaveLength(10 * played.length);
				expect(new Set(picks.map((fact) => fact.champion)).size).toBe(
					picks.length,
				);
				for (const { game } of played) {
					const bans = facts
						.filter(
							(fact) => fact.type === "draft.banned" && fact.game === game,
						)
						.map((fact) => fact.champion);
					const current = picks.filter((fact) => fact.game === game);
					expect(current).toHaveLength(10);
					if (game === 5) {
						expect(new Set(bans).size).toBe(10);
						for (const ban of bans) expect(POOL).toContain(ban);
						reachedDecider = true;
					}
					for (const { champion } of current) {
						expect(POOL).toContain(champion);
						expect(bans).not.toContain(champion);
					}
				}
			},
		),
		{ seed: 231, numRuns: 40 },
	);
	expect(reachedDecider).toBe(true);
}, 60_000);

describe("draft.ai (C1)", () => {
	it("plays legal series to the end, whatever the settings", async () => {
		const ai = fc.record(
			{
				personality: fc.constantFrom(...PERSONALITIES),
				coachRating: fc.integer({ min: 0, max: 50 }),
			},
			{ requiredKeys: ["personality"] },
		);
		const series = fc.oneof(
			fc.record({
				format: fc.constant("bo3"),
				fearless: fc.constantFrom("hard", "soft"),
			}),
			fc.record({ format: fc.constant("bo5"), fearless: fc.constant("off") }),
		);
		await fc.assert(
			fc.property(ai, ai, series, fc.nat(2 ** 31), (a, b, rules, seed) => {
				const { session: end, facts } = playOut(
					started([a, b], { ...rules, seed }),
				);
				expect(end.state.phase).toBe("over");
				expect(facts.at(-1)?.type).toBe("series.finished");
			}),
			{ numRuns: 15 },
		);
	});

	it("explains each ban and pick just before it", () => {
		const { facts } = playOut(
			started([{ personality: "meta" }, { personality: "comfort" }]),
		);
		const decided = facts.filter((f) => f.type === "ai.decided");
		expect(decided).toHaveLength(20);
		for (const fact of decided) {
			const next = facts[facts.indexOf(fact) + 1];
			expect(next?.type).toBe(
				fact.action === "ban" ? "draft.banned" : "draft.picked",
			);
			expect(next?.champion).toBe(fact.champion);
			const components = fact.components as { points: number }[];
			expect(components.reduce((sum, c) => sum + c.points, 0)).toBe(fact.total);
		}
	});

	it("assigns every role and chooses a side", () => {
		const { facts } = playOut(
			started([{ personality: "flex" }, { personality: "early" }]),
		);
		expect(facts.filter((f) => f.type === "draft.rolesAssigned")).toHaveLength(
			2,
		);
		expect(facts.filter((f) => f.type === "side.chosen")).toMatchObject([
			{ by: "draw" },
			{ by: "rest" },
		]);
		expect(facts.filter((f) => f.type === "ai.sideDecided")).toHaveLength(2);
	});

	it("is the same for the same seed (C3)", () => {
		const run = () =>
			playOut(
				started([
					{ personality: "pocket", difficulty: "easy" },
					{ personality: "counterpick" },
				]),
			).facts;
		expect(run()).toEqual(run());
	});

	it("does not play for a human team", () => {
		const s = started([null, { personality: "meta" }]);
		expect(send(s, "draft.ai", {}).response).toEqual({
			ok: false,
			error: { code: "wrong-action", params: { expected: "human" } },
		});
	});

	it("answers a human pick", () => {
		let s = started([null, { personality: "meta" }]);
		for (const payload of sideChoices(s.state, "forge"))
			s = send(s, "side.choose", payload).session;
		s = send(s, "draft.ban", { team: "forge", champion: null }).session;
		const result = send(s, "draft.ai", {});
		expect(
			result.response.ok && result.response.facts.map((f) => f.type),
		).toEqual(["ai.decided", "draft.banned"]);
	});
});

it.each(["forge", "shoal"])(
	"records the AI lineup before the human when %s plays blue",
	(blue) => {
		let s = started([null, "coach"]);
		for (const payload of sideChoices(s.state, blue))
			s = send(s, "side.choose", payload).session;
		const lineup = {
			top: "cragbell",
			jungle: "duskroot",
			mid: "prismoth",
			bot: "rillbow",
			support: "bronzehook",
		};
		const picks = Object.values(lineup).reverse();
		// Only one playable position per champion, acquired in reverse order.
		const champions = Object.entries(lineup).map(([role, id]) => ({
			...(fictionalContent.champions[0] as AiContent["champions"][number]),
			id,
			positions: [{ role: role as Role, tier: "S" as const }],
		}));
		const aiSide = blue === "shoal" ? "blue" : "red";
		const draft = s.state.draft as NonNullable<SeriesState["draft"]>;
		s = {
			...s,
			state: {
				...s.state,
				content: { ...fictionalContent, champions },
				draft: {
					...draft,
					step: 20,
					picks: { ...draft.picks, [aiSide]: picks },
				},
			},
		};
		const assigned = send(s, "draft.ai", {});
		expect(assigned.response).toMatchObject({
			ok: true,
			facts: [{ type: "draft.rolesAssigned", team: "shoal", roles: lineup }],
		});
		expect(
			draftView.parse(viewDraft(assigned.session.state, {})),
		).toMatchObject({
			[aiSide]: { roles: lineup, picks },
			turn: { team: "forge", action: "roles" },
		});
	},
);

it.each([
	["meta", "a"],
	["comfort", "b"],
] as const)(
	"uses the %s coach's priorities for two flex picks",
	(personality, top) => {
		let s = started([{ personality }, null]);
		for (const payload of sideChoices(s.state, "forge"))
			s = send(s, "side.choose", payload).session;
		const champions: AiContent["champions"] = [
			{
				id: "a",
				positions: [
					{ role: "top", tier: "S" },
					{ role: "mid", tier: "C" },
				],
			},
			{
				id: "b",
				positions: [
					{ role: "mid", tier: "S" },
					{ role: "top", tier: "C" },
				],
			},
			...(["jungle", "bot", "support"] as const).map((role) => ({
				id: role,
				positions: [{ role, tier: "S" as const }],
			})),
		].map((c) => ({
			...(fictionalContent.champions[0] as AiContent["champions"][number]),
			...c,
		})) as AiContent["champions"];
		const content = {
			...fictionalContent,
			champions,
			players: fictionalContent.players.map((p) => ({
				...p,
				mains: p.role === "top" ? ["b"] : [],
				secondary: [],
				weak: [],
			})),
		};
		const draft = s.state.draft as NonNullable<SeriesState["draft"]>;
		s = {
			...s,
			state: {
				...s.state,
				content,
				draft: {
					...draft,
					step: 20,
					picks: { ...draft.picks, blue: champions.map((c) => c.id) },
				},
			},
		};
		expect(send(s, "draft.ai", {}).response).toMatchObject({
			ok: true,
			facts: [{ type: "draft.rolesAssigned", roles: { top } }],
		});
	},
);

describe("draft.ai reads the coach's objective plan (issue #364)", () => {
	/** Both coaches put the baron side's objectives first: the plan of blue. */
	const baronFirst = {
		...fictionalMatchContent,
		teams: fictionalMatchContent.teams.map((team) => ({
			...team,
			strategy: { ...team.strategy, objectives: "baron" as const },
		})),
	};
	const played = () => {
		const start = send(
			openSession<SeriesState>(1, draftStateWith(fictionalContent, baronFirst)),
			"series.start",
			{
				teams: ["forge", "shoal"],
				format: "bo1",
				fearless: "hard",
				timer: false,
				pool: POOL,
				seed: 11,
				ai: [
					{ personality: "balanced", difficulty: "hard" },
					{ personality: "balanced", difficulty: "hard" },
				],
			},
		);
		if (!start.response.ok) throw new Error(JSON.stringify(start.response));
		let s = start.session;
		const facts: Fact[] = [];
		let red: string | undefined;
		for (let guard = 0; guard < 60 && s.state.phase !== "result"; guard++) {
			const result = send(s, "draft.ai", {});
			if (!result.response.ok) throw new Error(JSON.stringify(result.response));
			facts.push(...result.response.facts);
			s = result.session;
			red ??= s.state.draft?.red;
		}
		return { facts, red };
	};

	it("gives the red side's picks no points for a baron plan", () => {
		const { facts, red } = played();
		const picks = facts.filter(
			(f) => f.type === "ai.decided" && f.action === "pick" && f.team === red,
		);
		expect(picks).toHaveLength(5);
		for (const fact of picks) {
			const components = fact.components as { key: string; points: number }[];
			const side = components.find((c) => c.key === "sideObjectives");
			expect(side?.points ?? 0).toBe(0);
		}
	});

	it("explains the blue side it takes for its plan with planSide", () => {
		const decided = played().facts.filter((f) => f.type === "ai.sideDecided");
		const blue = decided.find((f) => f.choice === "blue");
		expect(blue).toBeDefined();
		const components = blue?.components as { key: string }[];
		expect(components.map((c) => c.key)).toContain("planSide");
	});
});
