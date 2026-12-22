import {
	type AiContent,
	MAX_PATCH_STEP,
	type PatchChange,
	type PatchReason,
	ROLES,
} from "@rift-legends/contracts";
import { roundHalfEven } from "../math/int";
import { int, pick, weighted } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng, type Rng } from "../rng/streams";
import { type Candidate, patchCandidates } from "./patch-candidates";
import type { PatchStats } from "./patch-stats";
import { byRole, type MetaState, tierCountsIn } from "./power";
import { powerLadder } from "./power-ladder";

// The patches of a career (plan 18, §4): each one nerfs what dominated the
// games since the last one, buffs what nobody played and adjusts a few more.

/** Champions a patch changes. */
const MIN_CHANGES = 8;
const MAX_CHANGES = 14;
/** Changes for dominance or oblivion, in ten (plan 18, decision 5). */
const TARGETED_IN_TEN = 7;
/** Smallest change, in tier steps; the largest one is `MAX_PATCH_STEP`. */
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
 */
function choose(
	rng: Rng,
	{ dominant, forgotten, others }: ReturnType<typeof patchCandidates>,
): Chosen[] {
	const total = int(rng, MIN_CHANGES, MAX_CHANGES);
	const targeted = roundHalfEven(total * TARGETED_IN_TEN, 10);
	const chosen: Chosen[] = [];
	const taken = new Set<string>();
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
	const power = byRole((role) => new Map(meta.power[role]));
	const lastChange = byRole((role) => new Map(meta.lastChange?.[role]));
	const ladders = byRole((role) =>
		powerLadder(meta.power[role], tierCountsIn(champions, role)),
	);
	const changes: PatchChange[] = [];
	for (const chosen of choose(rng, patchCandidates(meta, stats, champions))) {
		const { champion, role, reason, presence, picks, wins } = chosen;
		const size = int(rng, MIN_STEP, MAX_PATCH_STEP);
		const moved = ladders[role].move(champion, directionOf(rng, chosen) * size);
		if (!moved) continue;
		power[role].set(champion, moved.power);
		lastChange[role].set(champion, patch);
		changes.push({
			champion,
			role,
			step: moved.step,
			reason,
			presence,
			picks,
			wins,
		});
	}
	changes.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
	return {
		meta: { patch, power, lastChange },
		fact: { type: "meta.patched", patch, day, changes },
	};
}
