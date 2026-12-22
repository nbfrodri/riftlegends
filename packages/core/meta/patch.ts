import {
	type AiContent,
	MAX_PATCH_STEP,
	type PatchChange,
	type PatchReason,
	ROLES,
} from "@rift-legends/contracts";
import { clamp, roundHalfEven } from "../math/int";
import { int, pick, weighted } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng, type Rng } from "../rng/streams";
import {
	type Candidate,
	type PatchCandidates,
	patchCandidates,
} from "./patch-candidates";
import type { PatchStats } from "./patch-stats";
import { byRole, type MetaState, patchZero, tierCountsIn } from "./power";
import { reorder } from "./power-order";

// The patches of a career (plan 18, §4): each one nerfs what dominated the
// games since the last one, buffs what nobody played and adjusts a few more.

/** Champions a patch changes. */
const MIN_CHANGES = 8;
const MAX_CHANGES = 14;
/** Changes for dominance or oblivion, in ten (plan 18, decision 5). */
const TARGETED_IN_TEN = 7;
/** Smallest step a champion is sent, in tier steps; the largest, `MAX_PATCH_STEP`. */
const MIN_STEP = 5000;

export interface PatchInput {
	readonly careerSeed: number;
	/** The season day the patch comes on. */
	readonly day: number;
	readonly meta: MetaState;
	/** The games played since the last patch. */
	readonly stats: PatchStats;
}

export interface Patch {
	readonly meta: MetaState;
	readonly fact: {
		readonly type: "meta.patched";
		readonly patch: number;
		readonly day: number;
		readonly changes: readonly PatchChange[];
	};
}

type Chosen = Candidate & { readonly reason: PatchReason };

/**
 * The stream of a patch. It hashes its seed twice: patches that differ only in
 * their number, the last word, would tie their first draws (#1927).
 */
const patchRng = (careerSeed: number, patch: number) =>
	createRng(
		deriveSeed(
			deriveSeed(careerSeed, SCOPES.metaPatch, patch),
			SCOPES.metaPatch,
		),
	);

/**
 * Who the patch changes: the nerfs and the buffs share seven in ten, and the
 * adjustments take the rest. What a short pool leaves goes to the next ones.
 * Nobody in `stuck` can be chosen.
 */
function choose(
	rng: Rng,
	{ dominant, forgotten, others }: PatchCandidates,
	stuck: ReadonlySet<string>,
): Chosen[] {
	const total = int(rng, MIN_CHANGES, MAX_CHANGES);
	const targeted = roundHalfEven(total * TARGETED_IN_TEN, 10);
	const chosen: Chosen[] = [];
	const taken = new Set(stuck);
	const fill = (
		pool: readonly Candidate[],
		reason: PatchReason,
		size: number,
	) => {
		while (chosen.length < size) {
			const left = pool.filter(({ champion }) => !taken.has(champion));
			if (left.length === 0) return;
			// Only the dominant have an excess; the rest are all as likely.
			const weights = left.map(({ excess }) => excess || 1);
			const next = left[weighted(rng, weights)] as Candidate;
			taken.add(next.champion);
			chosen.push({ ...next, reason });
		}
	};
	fill(dominant, "dominant", roundHalfEven(targeted, 2));
	fill(forgotten, "forgotten", targeted);
	fill(dominant, "dominant", targeted);
	fill(others, "adjustment", total);
	fill(forgotten, "forgotten", total);
	fill(dominant, "dominant", total);
	return chosen;
}

const directionOf = (rng: Rng, { reason, directions }: Chosen) => {
	if (reason === "adjustment") return pick(rng, directions);
	return reason === "dominant" ? -1 : 1;
};

/** The next patch of a career, drawn from its own stream (M4, M8). */
export function applyPatch(
	{ careerSeed, day, meta, stats }: PatchInput,
	champions: AiContent["champions"],
): Patch {
	const patch = meta.patch + 1;
	const rng = patchRng(careerSeed, patch);
	const start = patchZero(champions).power;
	const candidates = patchCandidates(meta, stats, champions);
	const draw = (stuck: ReadonlySet<string>) => {
		const chosen = choose(rng, candidates, stuck);
		const wanted = byRole(() => new Map<string, number>());
		for (const candidate of chosen) {
			const size = int(rng, MIN_STEP, MAX_PATCH_STEP);
			wanted[candidate.role].set(
				candidate.champion,
				directionOf(rng, candidate) * size,
			);
		}
		const moved = byRole((role) =>
			reorder(
				meta.power[role],
				[...start[role].values()],
				tierCountsIn(champions, role),
				wanted[role],
			),
		);
		return { chosen, moved };
	};
	// A champion whose rivals all move its way cannot change, so it is not
	// news: the patch is drawn again without it, and keeps its size.
	const stuck = new Set<string>();
	let { chosen, moved } = draw(stuck);
	for (;;) {
		const still = chosen.filter((c) => !moved[c.role].steps.has(c.champion));
		if (still.length === 0) break;
		for (const { champion } of still) stuck.add(champion);
		({ chosen, moved } = draw(stuck));
	}
	const lastChange = byRole((role) => new Map(meta.lastChange?.[role]));
	const changes: PatchChange[] = [];
	for (const { champion, role, reason, presence, picks, wins } of chosen) {
		const step = moved[role].steps.get(champion);
		if (step === undefined) continue;
		lastChange[role].set(champion, patch);
		changes.push({
			champion,
			role,
			// Passing a tie, or making way for other changes, can take it further.
			step: clamp(step, -MAX_PATCH_STEP, MAX_PATCH_STEP),
			reason,
			presence,
			picks,
			wins,
		});
	}
	changes.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
	return {
		meta: { patch, power: byRole((role) => moved[role].power), lastChange },
		fact: { type: "meta.patched", patch, day, changes },
	};
}
