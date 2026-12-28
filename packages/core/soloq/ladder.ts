import {
	type CareerSoloq,
	playerId,
	SOLOQ_SIZE,
	type SoloqParams,
} from "@rift-legends/contracts";
import { idiv, max } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";

type Entry = CareerSoloq["entries"][number];

export interface SoloqPlayer {
	readonly id: string;
	readonly handle: string;
	readonly level: number;
	readonly kind: Entry["kind"];
	/** Whole level points, neutral until plan 57. */
	readonly form?: number;
}

interface Score {
	readonly person?: SoloqPlayer;
	readonly key: number;
	lp: number;
}

function rankAt(place: number): Entry["rank"] {
	if (place <= 30) return "challenger";
	return place <= 100 ? "grandmaster" : "master";
}

const STREAK_WEEKS = 4;

/** The extra seed word separates anchors from the weekly draw. */
function anchor(key: number, week: number) {
	const rng = createRng(deriveSeed(key, SCOPES.soloq, 0, week));
	return int(rng, -60, 60);
}

function streak(key: number, week: number) {
	const offset = week % STREAK_WEEKS;
	const start = week - offset;
	const from = anchor(key, start);
	const to = anchor(key, start + STREAK_WEEKS);
	return from + idiv((to - from) * offset, STREAK_WEEKS);
}

/** The season seed already derives from the career's. Week zero is preseason. */
export function ladder(
	{ seed, region, week }: SoloqParams & { seed: number },
	people: readonly SoloqPlayer[],
): Entry[] {
	const root = deriveSeed(seed, SCOPES.soloq, ...idWords(region));
	const pool: Score[] = people.map((person) => {
		const key = deriveSeed(root, SCOPES.soloq, 1, ...idWords(person.id));
		const base = (person.level + (person.form ?? 0)) * 20;
		return {
			person,
			key,
			lp: base + int(createRng(key), -120, 120),
		};
	});
	// Vacancies are the same anonymous accounts all season, in slot order.
	const fillers = createRng(deriveSeed(root, SCOPES.soloq, 0));
	for (let i = 0; pool.length < SOLOQ_SIZE; i++) {
		pool.push({
			key: deriveSeed(root, SCOPES.soloq, 0, i),
			lp: int(fillers, 500, 1750),
		});
	}
	for (const row of pool) {
		const weekly = createRng(deriveSeed(row.key, SCOPES.soloq, week));
		row.lp = max(0, row.lp + streak(row.key, week) + int(weekly, -10, 10));
	}
	pool.sort((a, b) => {
		const left = a.person?.id ?? "";
		const right = b.person?.id ?? "";
		const byId = left < right ? -1 : left > right ? 1 : 0;
		return b.lp - a.lp || a.key - b.key || byId;
	});
	return pool.slice(0, SOLOQ_SIZE).map(({ person, lp }, index): Entry => {
		const rank = rankAt(index + 1);
		if (!person || person.kind === "unknown")
			return { rank, lp, kind: "unknown" };
		const { kind, id, handle } = person;
		return { rank, lp, kind, player: playerId.parse(id), handle };
	});
}
