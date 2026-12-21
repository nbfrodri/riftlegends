import type { Emitted } from "../server/dispatcher";
import type { Career } from "./career";

export const handOver = (career: Career) => ({
	career,
	facts: [] as Emitted[],
});

export const retireIdle = handOver;
