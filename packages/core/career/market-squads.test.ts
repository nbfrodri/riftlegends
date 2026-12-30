import { MANAGER_PROFILES, type Role } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import type { MarketPlayer } from "./market-people";
import { gapsOf } from "./market-squads";

// Plan 52, gap 8 (#1763): each manager sees a weak position where they would.

const starter = (role: Role, level: number) =>
	[role, { id: role, role, level } as unknown as MarketPlayer] as const;

it("a Buyer looks for someone better sooner than the rest, and a Saver later", () => {
	const squad = {
		team: "shoal",
		level: 80,
		starters: new Map([
			starter("top", 80),
			starter("jungle", 77),
			starter("mid", 75),
			starter("bot", 73),
		]),
	};
	const looksFor = Object.fromEntries(
		MANAGER_PROFILES.map((profile) => [
			profile,
			gapsOf(squad, profile).map(({ role }) => role),
		]),
	);
	// Nobody plays support: that comes first for everyone.
	const usual = ["support", "bot", "mid"];
	expect(looksFor).toEqual({
		buyer: [...usual, "jungle"],
		youth: usual,
		winNow: usual,
		saver: ["support", "bot"],
		steady: usual,
	});
});
