import {
	commonsPhotosSchema,
	realPhotosSchema,
} from "@rift-legends/contracts/real-photos";
import { expect, test } from "vitest";
import { pastTitlesOf } from "./past-titles";
import rawCommons from "./real/commons-photos.json" with { type: "json" };
import rawPhotos from "./real/photos.json" with { type: "json" };

const { photos } = commonsPhotosSchema.parse(rawCommons);

test("every photo of Commons is of who played a real final and has no other", () => {
	const finalists = new Set(
		pastTitlesOf("real")
			.flatMap(({ champion, runnerUp }) => [
				...champion.squad,
				...(runnerUp?.squad ?? []),
			])
			.map(([id]) => id),
	);
	const official = new Set(
		realPhotosSchema.parse(rawPhotos).photos.map(({ player }) => player),
	);
	for (const { player } of photos) {
		expect(finalists, player).toContain(player);
		expect(official, player).not.toContain(player);
	}
	expect(photos.length).toBeGreaterThan(0);
});

test.each([
	["another licence", { licence: "CC BY-NC 4.0" }],
	["another page", { page: "https://example.com/File:a.jpg" }],
	["no author", { author: "" }],
])("a photo with %s is refused", (_, wrong) => {
	const [photo] = photos;
	const bad = { ...photo, credit: { ...photo?.credit, ...wrong } };
	expect(commonsPhotosSchema.safeParse({ photos: [bad] }).success).toBe(false);
});
