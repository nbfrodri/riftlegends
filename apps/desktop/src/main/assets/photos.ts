import { maxPlayerPhotoBytes } from "@rift-legends/contracts";
import {
	parseCommonsPhotoUrl,
	parseRiotPhotoUrl,
} from "@rift-legends/contracts/real-photos";
import { createRiotImageCache } from "./riot-images";

export const {
	readImage: readPhoto,
	readEntries: readPlayerPhotos,
	sync: syncPlayerPhotos,
} = createRiotImageCache(
	"players",
	(url) => parseRiotPhotoUrl(url) ?? parseCommonsPhotoUrl(url),
	maxPlayerPhotoBytes,
);
