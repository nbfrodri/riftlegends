import type { UseTranslationResponse } from "react-i18next";

/**
 * The `t` of `useTranslation()`, for helpers that receive it. Not
 * `ReturnType<typeof useTranslation>["t"]`: that one allows every key prefix of
 * the catalog, and past ~1,760 keys tsc gives up on it (TS2589).
 */
export type Translate = UseTranslationResponse<"translation", undefined>["t"];
