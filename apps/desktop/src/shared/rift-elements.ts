import type { Drake } from "@rift-legends/contracts";

/** The elemental rifts of a drake soul, each with its own minimap (#1310). */
export const riftElements = [
	"cloud",
	"hextech",
	"infernal",
	"mountain",
	"ocean",
] as const;
export type RiftElement = (typeof riftElements)[number];

/** Where the cache keeps the minimap of the rift, or of the base one. */
export const minimapPath = (element?: RiftElement) =>
	`map/summoners-rift${element ? `-${element}` : ""}.png`;

/** Where the cache keeps the icon of a dragon type (#2142). */
export const drakeIconPath = (drake: Drake) => `drakes/${drake}.png`;
