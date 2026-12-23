import { min } from "../math/int.ts";

const BOUNTIES = [0, 0, 0, 150, 300, 400, 500, 600, 700] as const;

/** Extra gold for killing a player with `kills` since his last death: a shutdown, from three (K25). */
export const spreeBounty = (kills: number) => BOUNTIES[min(kills, 8)] ?? 0;
