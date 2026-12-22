import type {
	RegionStyle,
	RegionStyles,
} from "@rift-legends/contracts/region-styles";

/** What a region over and undervalues. */
export type StyleBias = Pick<RegionStyle, "champions" | "identities" | "curve">;

/** No preference: fictional content and teams outside the real leagues. */
export const NEUTRAL_STYLE: StyleBias = Object.freeze({
	champions: [],
	identities: [],
	curve: { early: 0, mid: 0, late: 0 },
});

/**
 * Style of a league (plan 18, M15): its own, or its region's for a second
 * division. Without styles (fictional content) or a known league, neutral.
 */
export function regionStyleFor(
	styles: RegionStyles | undefined,
	league: string | undefined,
): StyleBias {
	const region = league === undefined ? undefined : styles?.leagues[league];
	return (
		styles?.regions.find((style) => style.region === region) ?? NEUTRAL_STYLE
	);
}
