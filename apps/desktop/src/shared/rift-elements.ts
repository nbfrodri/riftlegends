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
