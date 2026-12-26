import { maxPlayerPhotoBytes } from "@rift-legends/contracts";
import { parseRiotPhotoUrl } from "@rift-legends/contracts/real-photos";
import { createRiotImageCache } from "./riot-images";

export const {
	readImage: readPhoto,
	readEntries: readPlayerPhotos,
	sync: syncPlayerPhotos,
} = createRiotImageCache("players", parseRiotPhotoUrl, maxPlayerPhotoBytes);
