import type { Champion } from "../../content/content-index";
import { SCALE } from "../../math/fixed";

function coverage(
	champion: Champion,
	job: "tank" | "engage" | "carry" | "peel",
) {
	return (
		champion.archetypes.includes(job) ||
		(job === "carry" && champion.archetypes.includes("hypercarry"))
	);
}

function supplies(champion: Champion, type: "physical" | "magic") {
	return champion.damage === type || champion.damage === "mixed";
}

const JOBS = ["tank", "engage", "carry", "peel"] as const;
const DAMAGE = ["physical", "magic"] as const;

interface Traits {
	readonly jobs: readonly boolean[];
	/** Supplies [physical, magic] damage. */
	readonly supply: readonly [boolean, boolean];
}

const traitsOf = new WeakMap<Champion, Traits>();
function traits(champion: Champion): Traits {
	let known = traitsOf.get(champion);
	if (!known) {
		known = {
			jobs: JOBS.map((job) => coverage(champion, job)),
			supply: [supplies(champion, "physical"), supplies(champion, "magic")],
		};
		traitsOf.set(champion, known);
	}
	return known;
}

/** Units for a damage type that `same` allies supply already. */
function damageUnits(same: number, hasOpposite: boolean, only: boolean) {
	if (same === 0) return hasOpposite ? 3 : 0;
	return same >= 2 && only ? -5 : 0;
}

/** Scores candidates against fixed allies; the allies are inspected once. */
export function compositionFor(allies: readonly Champion[]) {
	const known = allies.map(traits);
	const covered = JOBS.map((_, i) => known.some((t) => t.jobs[i]));
	const sharing = [0, 1].map((i) => known.filter((t) => t.supply[i]).length);
	// Allies that supply the damage type the candidate would add.
	const hasOpposite = [
		known.some((t) => t.supply[1]),
		known.some((t) => t.supply[0]),
	];
	return (candidate: Champion) => {
		const { jobs, supply } = traits(candidate);
		let units = 0;
		for (let i = 0; i < JOBS.length; i++) {
			if (jobs[i] && !covered[i]) units += 2;
		}
		for (let i = 0; i < DAMAGE.length; i++) {
			if (!supply[i]) continue;
			units += damageUnits(
				sharing[i] as number,
				hasOpposite[i] as boolean,
				candidate.damage === DAMAGE[i],
			);
		}
		return units * SCALE;
	};
}
