import { maxPlayerPhotoBytes } from "@rift-legends/contracts";
import {
	parseRiotPhotoUrl,
	parseStaffPhotoUrl,
} from "@rift-legends/contracts/real-photos";
import { createRiotImageCache } from "./riot-images";

export const playerCache = createRiotImageCache(
	"players",
	parseRiotPhotoUrl,
	maxPlayerPhotoBytes,
);
export const staffCache = createRiotImageCache(
	"staff",
	parseStaffPhotoUrl,
	maxPlayerPhotoBytes,
);
export const { readImage: readPhoto, sync: syncPlayerPhotos } = playerCache;
