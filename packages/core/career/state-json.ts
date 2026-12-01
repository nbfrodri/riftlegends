/** Writes a state as JSON. */
export const writeState = (value: unknown): string => JSON.stringify(value);

/** Reads a state written by `writeState`. */
export const readState = (json: string): unknown => JSON.parse(json);
