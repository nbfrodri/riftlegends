import { AGE_ROLE_SHIFT, contentDatabase } from "@rift-legends/contracts";
import { describe, expect, it, vi } from "vitest";
import { agePeak } from "../players/age";
import { agingIn, withDevelopment } from "./aging";
import type { Career, CareerState } from "./career";
import { careerOf, firstYear, stillPreseason } from "./player-years.fixtures";

// What the card and the preseason report say of a player's years (plan 16,
// E17 and E18; #1434).

type Row = { player: string; level: number; attributes: object };

function preseason() {
	const { opened, ...game } = stillPreseason();
	const fact = opened.find(({ type }) => type === "players.developed");
	return { career: careerOf(game), rows: fact?.players as Row[] };
}

function read(career: Career, developed?: (year: number) => unknown) {
	const state = { career, setup: { developed } } as unknown as CareerState;
	const players = withDevelopment(state, career.content.content.players);
	return new Map(
		players.map((player) => [
			player.id,
			contentDatabase.shape.players.element.shape.development.parse(
				"development" in player ? player.development : undefined,
			),
		]),
	);
}

/** What the career started with of whatever `rows` changed of a player. */
function attributesOf(career: Career, id: string, rows: readonly Row[]) {
	const own = career.content.match.players.find((player) => player.id === id);
	const row = rows.find(({ player }) => player === id);
	return Object.fromEntries(
		Object.entries(own?.attributes ?? {}).filter(
			([key]) => key in (row?.attributes ?? {}),
		),
	);
}

describe("the development of the players of a career", () => {
	it("tells whoever changed, with the level they had the season before", () => {
		const { career, rows } = preseason();
		const developed = vi.fn(() => rows);
		read(career, developed);
		const told = read(career, developed);
		// The fact does not change in the season: it is read once.
		expect(developed.mock.calls).toEqual([[2027]]);
		const changed = new Map(rows.map((row) => [row.player, row]));
		for (const { id, level } of career.content.content.players)
			expect(told.get(id)?.last).toEqual(
				changed.has(id)
					? {
							levelBefore: level,
							before: attributesOf(career, id, rows),
							changes: changed.get(id)?.attributes,
						}
					: undefined,
			);
	});

	it("takes the level before from the season before, not from the first one", () => {
		const { career, rows } = preseason();
		const [row] = rows;
		const own = career.development.get(row?.player ?? "");
		if (!row || !own) throw new Error("nobody changed");
		const development = new Map(career.development).set(row.player, {
			...own,
			levels: [61, 62, 63],
		});
		const told = read({ ...career, development }, () => rows);
		expect(told.get(row.player)?.last?.levelBefore).toBe(62);
	});

	it("takes each figure before from the last year that changed it", () => {
		const { career } = preseason();
		const [player] = career.development.keys();
		const own = career.development.get(player ?? "");
		if (!player || !own) throw new Error("nobody developed");
		const change = (value: number) => [value, 100, 0, 0, 0];
		const facts = new Map([
			[2024, { macro: change(41), vision: change(51) }],
			[2025, { macro: change(42) }],
			[2027, { macro: change(44), vision: change(52), focus: change(61) }],
		]);
		const developed = vi.fn((year: number) => {
			const attributes = facts.get(year);
			return attributes && [{ player, age: 20, level: 60, attributes }];
		});
		const development = new Map(career.development).set(player, {
			...own,
			levels: [60, 60, 60, 60],
		});
		const told = read({ ...career, development }, developed);
		expect(told.get(player)?.last?.before).toEqual({
			macro: 42,
			vision: 51,
			focus: career.content.match.players.find(({ id }) => id === player)
				?.attributes.focus,
		});
		// 2026 changed nothing, and no year before the first of the curves is read.
		expect(developed.mock.calls).toEqual([[2027], [2024], [2025], [2026]]);
	});

	it("knows the peak of the user's players and only a range of the others", () => {
		const { career } = preseason();
		for (const team of ["forge", "shoal"]) {
			const told = read({ ...career, team });
			for (const player of career.content.content.players) {
				const { min, max } = told.get(player.id)?.peak ?? { min: 0, max: 0 };
				const real =
					25 + AGE_ROLE_SHIFT[player.role] + agePeak(career.seed, player.id);
				expect(min <= real && real <= max).toBe(true);
				expect(min === max).toBe(player.team === team);
			}
		}
	});

	it("knows nobody's peak once the user is sacked", () => {
		const { career } = preseason();
		const sacked = { ...career, sacked: {} } as unknown as Career;
		for (const development of read(sacked).values())
			expect(development?.peak.min).toBeLessThan(development?.peak.max ?? 0);
	});

	it("has ages and peaks but no changes in a career that has not aged", () => {
		const career = careerOf(firstYear());
		const developed = vi.fn();
		const told = read(career, developed);
		expect(developed).not.toHaveBeenCalled();
		for (const player of career.content.content.players) {
			const { last, ...rest } = told.get(player.id) ?? {};
			expect(last).toBeUndefined();
			expect(rest).toMatchObject(agingIn(career, 2026, player));
		}
	});

	it("goes on without the fact, as a saved career that has none", () => {
		const { career } = preseason();
		for (const development of read(career, () => undefined).values())
			expect(development?.last).toBeUndefined();
	});
});
