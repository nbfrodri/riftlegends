import { join } from "node:path";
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
const outside = careerFolder();

it("gives no career any decision, new, loaded or imported", async () => {
	const host = hosts.host({ league: 4 });
	const game = client(host);
	const id = careerId(game.send("career.create", forge));
	const setups = vi.mocked(core.careerStateWith).mock.calls;
	const path = join(outside.folder(), "forge.rlcareer");
	await host.handle({ id: 100, op: "export", career: id, path });
	const before = setups.length;
	const { result } = await host.handle({ id: 101, op: "import", path });
	expect(result).toMatchObject({ ok: true });
	// It is read as a career before it is let in.
	expect(setups.length).toBeGreaterThan(before);
	client(hosts.host({ packaged: false })).send("career.load", { id });
	for (const [setup] of setups) expect(setup).not.toHaveProperty("dilemmas");
});
