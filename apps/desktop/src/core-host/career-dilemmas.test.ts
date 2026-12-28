import * as core from "@rift-legends/core";
import { expect, it, vi } from "vitest";
import { careerFolder, careerId, client, forge } from "./career.fixtures";

// Plan 55: no decision reaches the player until its card exists (#2090). The
// host gives a career no situations, and without them the core asks nothing
// and saves nothing (`dilemmas/cycle.test.ts`).

vi.mock("@rift-legends/core", async (original) => {
	const actual = await original<typeof core>();
	return { ...actual, careerStateWith: vi.fn(actual.careerStateWith) };
});

const hosts = careerFolder();

it("gives no career any decision to ask for, new or loaded", () => {
	const game = client(hosts.host({ league: 4 }));
	const id = careerId(game.send("career.create", forge));
	client(hosts.host({ packaged: false })).send("career.load", { id });
	const setups = vi.mocked(core.careerStateWith).mock.calls;
	expect(setups.length).toBeGreaterThanOrEqual(2);
	for (const [setup] of setups) expect(setup).not.toHaveProperty("dilemmas");
});
