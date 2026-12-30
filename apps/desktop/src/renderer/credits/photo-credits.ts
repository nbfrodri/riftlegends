import type { CommonsPhoto } from "@rift-legends/contracts/real-photos";
import commons from "../../../../../packages/core/content/real/commons-photos.json";

/** The photos with an author to cite (#2220), as they are shown. */
export const COMMONS_PHOTOS: readonly Pick<
	CommonsPhoto,
	"player" | "name" | "credit"
>[] = commons.photos;
