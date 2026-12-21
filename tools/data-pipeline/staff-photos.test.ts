import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { person } from "./normalization.ts";
import { leagues, snapshotFile } from "./scope.ts";
import { writeStaffPhotos } from "./staff-photos.ts";

test("pages by tournament, matches exact identities and tries the newest safe profile first", async ({
	onTestFinished,
}) => {
	const dir = await mkdtemp(join(tmpdir(), "rift-staff-photos-"));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	const link = "Star (Private Name)";
	const id = person(link).id;
	const write = (file: string, value: unknown) =>
		writeFile(join(dir, file), JSON.stringify(value));
	await write("staff.json", [{ id }, { id: "Twin" }, { id: "Sky" }]);
	for (const league of leagues)
		await write(snapshotFile(league.id), {
			tournaments: [{ id: `${league.id}/Cup` }],
		});
	const row = (
		Link: string,
		FileName: string,
		Tournament = "",
		SortDate = "",
	) => ({ title: { Link, FileName, Tournament, SortDate } });
	const photo =
		"https://static.wikia.nocookie.net/lolesports_gamepedia_en/images/8/8b/Star_2025_Summer.png";
	const bytes = Buffer.from("ffd8ffe0", "hex");
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		const request = new URL(String(input));
		if (request.hostname === "lol.fandom.com") {
			const rows =
				request.searchParams.get("offset") === "0"
					? Array(500).fill(row(link, "Older.png", "LCK 2024 Summer"))
					: [
							row(link, "Star (Private Name).png", "LCK 2027"),
							row(link, "Star 2026.png"),
							row(link, "Star 2025 Spring.png"),
							row(link, "Star 2025 Summer.png"),
							row("Star (Other Name)", "Other.png", "LCK 2028"),
							row("Twin (One)", "One.png"),
							row("Twin (Two)", "Two.png"),
							row("Sky", "Sky 2024.jpg", "", "2024-01-02"),
							row("Sky", "Sky recent.jpg", "", "2024-08-03"),
						];
			return Response.json({ cargoquery: rows });
		}
		return new Response(
			request.pathname.endsWith("Star_2026.png") ? "GIF89a" : bytes,
		);
	});
	const options = {
		cacheDir: dir,
		outputDir: dir,
		fetch,
		sleep: async () => {},
		maxAttempts: 1,
	};
	await writeStaffPhotos(options);
	const calls = fetch.mock.calls.map(([url]) => new URL(String(url)));
	const query = calls[0]?.searchParams;
	expect(query?.get("tables")).toBe("TournamentPlayers=TP,PlayerImages=PI");
	expect(query?.get("join_on")).toBe("TP.Link=PI.Link");
	expect(query?.get("where")).toContain("'LCK/Cup'");
	expect(query?.get("where")).toContain("PI.IsProfileImage='1'");
	expect(calls[1]?.searchParams.get("offset")).toBe("500");
	expect(calls.slice(2).map((u) => u.pathname.split("/").at(-1))).toEqual([
		"Sky_recent.jpg",
		"Star_2026.png",
		"Star_2025_Summer.png",
	]);
	for (const [, init] of fetch.mock.calls.slice(2))
		expect(init?.redirect).toBe("error");
	const result = JSON.parse(
		await readFile(join(dir, "staff-photos.json"), "utf8"),
	);
	expect(result.photos).toEqual([
		expect.objectContaining({ staff: "Sky" }),
		{
			staff: id,
			url: photo,
			mime: "image/jpeg",
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		},
	]);
	expect(result.provenance.source).toBe("Leaguepedia");
	expect(JSON.stringify(calls)).not.toContain("Private");
	for (const file of await readdir(dir))
		expect(await readFile(join(dir, file), "utf8")).not.toContain("Private");
});

test("ignores a shared image, ranks numbered splits and replays cached metadata offline", async ({
	onTestFinished,
}) => {
	const dir = await mkdtemp(join(tmpdir(), "rift-staff-splits-"));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	await writeFile(
		join(dir, "staff.json"),
		JSON.stringify([{ id: "Orbit" }, { id: "Nova" }]),
	);
	for (const { id } of leagues)
		await writeFile(
			join(dir, snapshotFile(id)),
			JSON.stringify({ tournaments: [{ id }] }),
		);
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		if (new URL(String(input)).hostname !== "lol.fandom.com")
			return new Response(Buffer.from("RIFF0000WEBP"));
		return Response.json({
			cargoquery: [
				{
					title: {
						Link: "Orbit",
						FileName: "Shared.webp",
						Tournament: "Cup 2027",
					},
				},
				{
					title: {
						Link: "Nova",
						FileName: "Shared.webp",
						Tournament: "Cup 2027",
					},
				},
				{
					title: {
						Link: "Orbit",
						FileName: "B.webp",
						Tournament: "League 2026 Split 1",
					},
				},
				{
					title: {
						Link: "Orbit",
						FileName: "A.webp",
						Tournament: "League 2026 Split 2",
					},
				},
			],
		});
	});
	const options = {
		cacheDir: dir,
		outputDir: dir,
		fetch,
		sleep: async () => {},
	};
	await writeStaffPhotos(options);
	const read = () => readFile(join(dir, "staff-photos.json"), "utf8");
	const file = await read();
	expect(JSON.parse(file).photos).toEqual([
		expect.objectContaining({
			staff: "Orbit",
			url: expect.stringMatching(/\/A\.webp$/),
		}),
	]);
	await writeStaffPhotos({ ...options, offline: true });
	expect(await read()).toBe(file);
	expect(fetch).toHaveBeenCalledTimes(2);
});
