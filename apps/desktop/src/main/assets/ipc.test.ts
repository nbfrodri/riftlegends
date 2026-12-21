import type { ChampionCatalog } from "@rift-legends/contracts";
import { expect, test, vi } from "vitest";
import { createAssetsApi } from "../../preload/assets";
import { registerAssetIpc } from "./ipc";

test("validates the sender and rejects any arguments before handling asset IPC", async () => {
	const mainFrame = {};
	const handlers = new Map<
		string,
		(event: { senderFrame: unknown }, ...args: unknown[]) => unknown
	>();
	const window = {
		webContents: { mainFrame, send: vi.fn() },
		once: vi.fn(),
	};
	const ipc = {
		handle: (
			channel: string,
			handler: NonNullable<ReturnType<typeof handlers.get>>,
		) => handlers.set(channel, handler),
		removeHandler: (channel: string) => handlers.delete(channel),
	};
	const cache = {
		getChampions: vi.fn(
			(): ChampionCatalog => [
				{
					id: "MonkeyKing",
					key: 62,
					names: { es: "Wukong", en: "Wukong" },
					titles: { es: "El Rey Mono", en: "The Monkey King" },
					classes: ["fighter"],
				},
			],
		),
		syncTeamLogos: vi.fn(async () => ({ failed: [] })),
		syncLeagueLogos: vi.fn(async () => ({ failed: [] })),
		getLeagueLogos: vi.fn(async () => ({
			LCK: "rift-asset://leagues/leagues/lck.png",
		})),
		getTeamLogos: vi.fn(async () => ({
			"Gen.G": "rift-asset://logos/teams/gen-g.png",
		})),
		getPlayerPhotos: vi.fn(async () => ({
			mid: "rift-asset://photos/players/mid.png",
		})),
		getStaffPhotos: vi.fn(async () => ({
			mid: "rift-asset://staff-photos/staff/mid.png",
		})),
		getItems: vi.fn(async () => ({
			"3031": { en: "Infinity Edge", es: "Filo infinito", icon: true },
		})),
		getStatus: vi.fn(() => ({ state: "missing" as const })),
		sync: vi.fn(async () => ({ state: "missing" as const })),
		subscribe: vi.fn(() => () => {}),
		subscribeTeamLogos: vi.fn(() => () => {}),
		syncPlayerPhotos: vi.fn(async () => {}),
		subscribePlayerPhotos: vi.fn(() => () => {}),
		syncSounds: vi.fn(async () => {}),
		getSounds: vi.fn(async () => ({ lock: new Uint8Array([79, 103]) })),
		size: vi.fn(async () => 2_500_000),
		clear: vi.fn(async () => ({ state: "missing" as const })),
	};
	registerAssetIpc(window as never, ipc as never, cache);
	for (const channel of [
		"assets:status",
		"assets:sync",
		"assets:champions",
		"assets:items",
		"assets:teamLogos",
		"assets:playerPhotos",
		"assets:staffPhotos",
		"assets:leagueLogos",
		"assets:sounds",
		"assets:size",
		"assets:clear",
	]) {
		const handle = handlers.get(channel);
		expect(handle).toBeDefined();
		expect(() => handle?.({ senderFrame: {} })).toThrow(
			"requires the main frame",
		);
		expect(() => handle?.({ senderFrame: mainFrame }, undefined)).toThrow(
			"takes no arguments",
		);
		expect(() =>
			handle?.({ senderFrame: mainFrame }, { path: "ignored" }),
		).toThrow("takes no arguments");
	}
	expect(cache.getStatus).not.toHaveBeenCalled();
	expect(cache.sync).not.toHaveBeenCalled();
	expect(cache.getChampions).not.toHaveBeenCalled();
	expect(cache.clear).not.toHaveBeenCalled();
	await expect(
		handlers.get("assets:sync")?.({ senderFrame: mainFrame }),
	).resolves.toEqual({
		state: "missing",
	});
	const bridge = createAssetsApi({
		invoke: async (channel, ...args) =>
			handlers.get(channel)?.({ senderFrame: mainFrame }, ...args),
		on: vi.fn(),
		off: vi.fn(),
	});
	await expect(bridge.teamLogos()).resolves.toEqual({
		"Gen.G": "rift-asset://logos/teams/gen-g.png",
	});
	await expect(bridge.playerPhotos()).resolves.toEqual({
		mid: "rift-asset://photos/players/mid.png",
	});
	await expect(bridge.staffPhotos()).resolves.toEqual({
		mid: "rift-asset://staff-photos/staff/mid.png",
	});
	await expect(bridge.champions()).resolves.toEqual(cache.getChampions());
	await expect(bridge.items()).resolves.toEqual(await cache.getItems());
	await expect(bridge.leagueLogos()).resolves.toEqual(
		await cache.getLeagueLogos(),
	);
	await expect(bridge.sounds()).resolves.toEqual({
		lock: new Uint8Array([79, 103]),
	});
	await expect(bridge.size()).resolves.toBe(2_500_000);
	await expect(bridge.clear()).resolves.toEqual({ state: "missing" });
	expect(cache.clear).toHaveBeenCalledOnce();
});

test("an error keeps only the disk's reason (#1364), never its details", async () => {
	const mainFrame = {};
	const handlers = new Map<
		string,
		(event: { senderFrame: unknown }) => unknown
	>();
	const status = {
		state: "error" as const,
		reason: "ENOSPC: no space left on device, open '/home/me/assets/x.part'",
		disk: "disk-full" as const,
	};
	const cache = {
		getStatus: () => status,
		sync: async () => status,
		subscribe: () => () => {},
		subscribeTeamLogos: () => () => {},
		subscribePlayerPhotos: () => () => {},
	};
	registerAssetIpc(
		{ webContents: { mainFrame, send: vi.fn() }, once: vi.fn() } as never,
		{
			handle: (
				channel: string,
				handler: NonNullable<ReturnType<typeof handlers.get>>,
			) => handlers.set(channel, handler),
			removeHandler: vi.fn(),
		} as never,
		cache as never,
	);
	for (const channel of ["assets:status", "assets:sync"])
		expect(await handlers.get(channel)?.({ senderFrame: mainFrame })).toEqual({
			state: "error",
			disk: "disk-full",
		});
});
