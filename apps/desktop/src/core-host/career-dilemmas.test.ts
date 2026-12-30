import { join } from "node:path";
import * as core from "@rift-legends/core";
import { expect, it, vi } from "vitest";
import { careerFolder, careerId, client, forge } from "./career.fixtures";

// Plan 55 (#2090): every career of the app can be asked for a decision, also
// one saved before they existed. The core does the rest: when they come, never
// with a day half played, is in `dilemmas/cycle.test.ts`.

vi.mock("@rift-legends/core", async (original) => {
	const actual = await original<typeof core>();
	return { ...actual, careerStateWith: vi.fn(actual.careerStateWith) };
});

const hosts = careerFolder();
const outside = careerFolder();

it("gives every career its decisions, new, loaded or imported", async () => {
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
	for (const [setup] of setups) expect(setup.dilemmas).toBe(core.DILEMMAS);
	expect(core.DILEMMAS.length).toBeGreaterThan(0);
});
