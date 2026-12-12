declare const brand: unique symbol;

/**
 * A `T` that only fits where `K` goes (plan 43): game seconds, days, the map
 * number. Ids carry Zod's brand instead (`ids.ts`), so parsing gives them.
 */
export type Brand<T, K extends string> = T & { readonly [brand]: K };
