export {
	type CareerSetup,
	type CareerState,
	careerStateWith,
} from "./career/career";
export type { CareerReads, PastRows, SeasonDay } from "./career/career-past";
export * from "./career/day-reached";
export { DILEMMAS } from "./career/dilemmas/catalogue";
export { careerDispatcher } from "./career/handlers";
export { careerTeamHistory } from "./career/history-club";
export { careerPlayerCareer, realPlayerCareer } from "./career/history-player";
export { careerTitles, type HistoryRows } from "./career/history-titles";
export { careerHistory, type FinalRecord } from "./career/history-year";
export type { MailFile } from "./career/mail/kept";
export { keptMail } from "./career/mail/kept";
export type { MailContext, MailRow, MailThread } from "./career/mail/threads";
export { managerTrajectory } from "./career/manager-history";
export { managerNews } from "./career/manager-news";
export { marketClosed } from "./career/market-closed";
export { MARKET_LOG_FACTS, marketLogStart } from "./career/market-log";
export { marketMoves } from "./career/market-moves";
export { careerNews, careerNewsSeason } from "./career/news/index";
export type { NewsFile, NewsRows, PastSeries } from "./career/news/read";
export { careerRecord } from "./career/player-record";
export * from "./career/projections";
export { openingRanking } from "./career/ranking-projection";
export * from "./career/saved-career";
export * from "./career/saved-season";
export { lastDayOf } from "./career/season-days";
export * from "./career/trajectory";
export { upgradeCareer } from "./career/upgrade";
export type { CareerWeek } from "./career/weeks";
export { buildCalendar } from "./competition/calendar";
export {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "./competition/handlers";
export * from "./competition/season";
export {
	closedSeriesMatch,
	closedSeriesSummary,
	type SeriesRecord,
	unknownSeries,
} from "./competition/season-records";
export * from "./content/index";
export * from "./draft/index";
export { createOddsReader } from "./odds/reader";
export { popularity, todayPopularity } from "./players/popularity";
export { popularityCourse } from "./players/popularity-course";
export * from "./server/debug";
export * from "./server/dispatcher";
export * from "./stats/lines";
export { CONTENT_VERSION, SIM_VERSION } from "./version";
