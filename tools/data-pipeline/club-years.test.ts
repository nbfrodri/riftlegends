import { readFile } from "node:fs/promises";
import type { CareerYear } from "@rift-legends/contracts/real-player-careers";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { buildClubYears } from "./club-years.ts";
import { parsePlayerCareers } from "./player-careers.ts";

const SEASON = 2026;
const career = (clubs: Readonly<Record<number, readonly string[]>>) =>
	Object.entries(clubs).map(
		([year, names]): CareerYear => ({
			year: Number(year),
			regions: [],
			clubs: names,
			...(names.length ? {} : { unknown: "no-team" }),
		}),
	);
const yearsOf = (
	clubs: Readonly<Record<number, readonly string[]>>,
	teams = ["T1", "Gen.G"],
) => buildClubYears([{ id: "one", years: career(clubs) }], teams, SEASON);
const one = (team: string, since: number) => ({ id: "one", team, since });

test("#2052: the years in a row up to the last finished season", () => {
	expect(yearsOf({ 2023: ["Gen.G"], 2024: ["T1"], 2025: ["T1"] })).toEqual([
		one("T1", 2024),
	]);
});

test("#2052: the season in play is no year of the past", () => {
	expect(yearsOf({ 2026: ["T1"] })).toEqual([]);
	expect(yearsOf({ 2025: ["T1"], 2026: ["Gen.G"] })).toEqual([one("T1", 2025)]);
});

test("#2052: a former name and the academy are the same club", () => {
	const names = { 2023: ["SK Telecom T1"], 2024: ["T1 Challengers"] };
	expect(yearsOf({ ...names, 2025: ["T1"] })).toEqual([one("T1", 2023)]);
});

test("#2052: a year elsewhere, without a club or without games ends the count", () => {
	const last = { 2022: ["T1"], 2024: ["T1"], 2025: ["T1"] };
	for (const between of [{ 2023: ["Gen.G"] }, { 2023: [] }, {}])
		expect(yearsOf({ ...last, ...between })).toEqual([one("T1", 2024)]);
});

test("#2052: without a last season on record there is no figure", () => {
	expect(yearsOf({ 2023: ["T1"], 2024: ["T1"] })).toEqual([]);
	expect(yearsOf({ 2024: ["T1"], 2025: [] })).toEqual([]);
});

test("#2052: who changed club during the last season has a row for each", () => {
	expect(yearsOf({ 2024: ["T1"], 2025: ["T1", "Gen.G"] })).toEqual([
		one("Gen.G", 2025),
		one("T1", 2024),
	]);
	expect(yearsOf({ 2025: ["T1", "Someone else"] })).toEqual([one("T1", 2025)]);
});

test("#2052: he was at the club every year since, and not the one before", async () => {
	const clubs = fc.uniqueArray(fc.constantFrom<string>("T1", "Gen.G"));
	await fc.assert(
		fc.property(fc.array(clubs, { minLength: 1, maxLength: 8 }), (byYear) => {
			const first = SEASON - byYear.length;
			const rows = yearsOf(
				Object.fromEntries(byYear.map((names, i) => [first + i, names])),
			);
			expect(rows.map(({ team }) => team)).toEqual(
				[...(byYear.at(-1) ?? [])].sort(),
			);
			for (const { team, since } of rows) {
				const stay = byYear.slice(since - first);
				expect(stay.every((names) => names.includes(team))).toBe(true);
				expect(byYear[since - first - 1] ?? []).not.toContain(team);
			}
		}),
	);
});

test("#2052: club-years.json is up to date with the careers and the names", async () => {
	const read = (name: string) =>
		readFile(
			new URL(`../../packages/core/content/real/${name}`, import.meta.url),
			"utf8",
		);
	const { players, season } = parsePlayerCareers(
		await read("player-careers.json"),
	);
	const teams: { id: string }[] = JSON.parse(await read("teams.json"));
	const rows = buildClubYears(
		players,
		teams.map(({ id }) => id),
		season,
	);
	expect(JSON.parse(await read("club-years.json"))).toEqual(rows);
	expect(rows).toContainEqual({ id: "Faker", team: "T1", since: 2013 });
});
