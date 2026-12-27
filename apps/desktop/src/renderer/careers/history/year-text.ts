/** The most years that fit in full across a screen of 1280 pixels. */
const FULL = 20;

/** «2032», or «’32» when there are many side by side. */
export const yearText = (year: number, shown: number) =>
	shown > FULL ? `’${String(year).slice(2)}` : String(year);
