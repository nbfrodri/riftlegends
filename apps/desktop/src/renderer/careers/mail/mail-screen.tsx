import {
	type CareerOverview,
	CONTRACT_VERSION,
	type OpenDilemma,
} from "@rift-legends/contracts";
import { CalendarDays } from "lucide-react";
import {
	type Ref,
	type RefObject,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useActiveSeason } from "../../competition/active-season";
import { dayDate } from "../../competition/names";
import { useContentDatabase } from "../../competition/season";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { databasePlayers } from "../../database/database-filters";
import { SeriesContentProvider } from "../../draft/session";
import { useMarketRows, useNegotiations } from "../../market/market-data";
import { useUntil } from "../../market/window-text";
import { useCareerSession, useGameDate } from "../career-session";
import {
	ClosedDecision,
	OpenDecision,
	useOpenDecision,
} from "../decision/decision";
import { Crest } from "../news/drawing-parts";
import { CastProvider, castOf } from "../news/news-data";
import { useOffers } from "../offers";
import { useKeptLetters } from "./kept-letters";
import { type Mail, useMail } from "./mail-data";
import { useMailLinks } from "./mail-links";
import { Message } from "./message";
import { NoMail } from "./no-mail";
import { KeptList, WaitingList } from "./rows";
import { type MailContext, useWaitingLetters } from "./waiting-letters";

// Carrera > Correo (plan 56, design A; #2123): a message open and, next to it,
// what waits for the user's answer and what is only to read. Nothing is
// answered here but a decision (#2090): the rest, where it always was.

/** The message that is open: without one, the most urgent. */
export interface MailSearch {
	readonly message?: string | undefined;
	/** The last fact of one to read, which may be in an older page. */
	readonly position?: number | undefined;
}
export const parseMailSearch = ({
	message,
	position,
}: Record<string, unknown>): MailSearch => ({
	message: typeof message === "string" ? message : undefined,
	position: typeof position === "number" ? position : undefined,
});

interface Place {
	readonly search: MailSearch;
	readonly onSearch: (search: MailSearch) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function MailScreen(place: Place) {
	const { t } = useTranslation();
	const session = useCareerSession()?.session;
	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(12px,2vh,24px)]">
			{session === undefined ? (
				<h1 className="sr-only">{t("shell.nav.mail")}</h1>
			) : (
				<SeriesContentProvider sessionId={session}>
					<MailOf session={session} {...place} />
				</SeriesContentProvider>
			)}
		</section>
	);
}

function MailOf({ session, search, onSearch }: Place & { session: number }) {
	const { t } = useTranslation();
	const { mine } = useActiveSeason();
	const mail = useMail(session, search);
	const home = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: () => false },
	);
	const { data: database, error: contentError } = useContentDatabase(session);
	const cast = useMemo(() => castOf(database), [database]);
	const heading = useRef<HTMLHeadingElement>(null);
	const list = useRef<HTMLUListElement>(null);
	/** Once a message is answered: the next one that waits, or the title. */
	const next = useMemo<RefObject<HTMLElement | null>>(
		() => ({
			get current() {
				return list.current?.querySelector("button") ?? heading.current;
			},
		}),
		[],
	);
	const links = useMailLinks(session, database, next);
	const players = useMemo(
		() => (database ? databasePlayers(database) : []),
		[database],
	);
	const { rows } = useMarketRows(players);
	const terms = useMemo(
		() =>
			new Map<string, (typeof rows)[number]["market"]>(
				rows.map(({ id, market }) => [id, market]),
			),
		[rows],
	);
	const talks = useNegotiations();
	const jobs = useOffers(session);
	const question = useOpenDecision(session);
	const error = question.error ?? mail.error ?? home.error ?? contentError;
	const isReady = mail.isReady && !!home.data && !!database;
	const count = mail.waiting.length;
	return (
		<CastProvider value={cast}>
			<header className="flex h-[clamp(24px,2.1vw,40px)] shrink-0 items-center gap-6">
				<h1
					ref={heading}
					tabIndex={-1}
					className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading outline-none"
				>
					{t("shell.nav.mail")}
				</h1>
				{isReady && (
					<p className="text-[15px] text-muted">
						{count
							? t("career.mail.waiting", { count })
							: t("career.mail.quiet")}
					</p>
				)}
			</header>
			{error ? (
				<CoreErrorMessage error={error} />
			) : !isReady || !home.data ? (
				<p role="status">{t("draft.loading")}</p>
			) : (
				<Letters
					mail={mail}
					context={{
						cast,
						links,
						home: home.data,
						club: home.data.sacked ? null : home.data.team,
						termsOf: (player) => terms.get(player),
						talks: talks.data ?? [],
						jobs: jobs.data ?? [],
					}}
					home={home.data}
					question={question.data ?? null}
					message={search.message}
					onOpen={onSearch}
					list={list}
				>
					<NoMail database={database} team={mine} />
				</Letters>
			)}
			{links.card}
		</CastProvider>
	);
}

/** The rows of both lists, with what each message says. */
function useRows(mail: Mail, context: MailContext, home: CareerOverview) {
	const { i18n } = useTranslation();
	const waitingLetter = useWaitingLetters(context);
	const keptLetter = useKeptLetters(context);
	const today = Date.parse(useGameDate());
	const until = useUntil(home.year);
	const daysTo = (day: number) =>
		Math.max(0, Math.round((Date.UTC(home.year, 0, 1 + day) - today) / DAY_MS));
	// A season starts in November: the year is the calendar's, not its own.
	const yearOf = (time: number) => new Date(time).getUTCFullYear();
	const dateOf = (year: number, day: number) =>
		dayDate(
			year,
			day,
			i18n.language,
			yearOf(Date.UTC(year, 0, 1 + day)) !== yearOf(today),
		);
	return {
		waiting: mail.waiting.map((message) => ({
			id: message.id,
			letter: waitingLetter(message),
			isNew: mail.isNew(message),
			days: message.day === null ? null : daysTo(message.day),
			until: message.day === null ? null : until(message.day),
			isDecision: message.kind === "dilemma",
		})),
		kept: mail.kept.map((message) => ({
			id: message.id,
			letter: keptLetter(message),
			isNew: mail.isNew(message),
			date: dateOf(message.year, message.day),
			position: message.position,
			oldTeam: message.team === context.club ? null : message.team,
			isOfNow: message.team === context.club && message.year === home.year,
			decision: message.kind === "dilemma" ? message : null,
		})),
	};
}

function Letters({
	mail,
	context,
	home,
	question,
	message,
	onOpen,
	list,
	children,
}: {
	mail: Mail;
	context: MailContext;
	home: CareerOverview;
	/** The decision that waits, whose message is its card. */
	question: OpenDilemma | null;
	/** The one picked, if any: once answered it no longer waits. */
	message: string | undefined;
	onOpen: (search: MailSearch) => void;
	list: RefObject<HTMLUListElement | null>;
	/** What takes their place without any. */
	children: React.ReactNode;
}) {
	const { t } = useTranslation();
	const label = useId();
	const rows = useRows(mail, context, home);
	const { waiting, kept } = rows;
	const { list: keptList, readMore } = useOlder(kept.length, mail.more);
	const { urgent, read, title, setAnswered } = useOpened(rows, message);
	const pick = (search: MailSearch) => {
		setAnswered(null);
		onOpen(search);
	};
	const open = urgent ?? read;
	if (!open) return children;
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_clamp(324px,25.3vw,460px)] grid-rows-[minmax(0,1fr)] gap-3">
			<Opened
				urgent={urgent}
				read={read}
				question={question}
				title={title}
				onAnswered={setAnswered}
			/>
			<div className="flex min-h-0 min-w-0 flex-col gap-3">
				{waiting.length > 0 && (
					<WaitingList
						rows={waiting}
						list={list}
						open={open.id}
						onOpen={(message) => pick({ message })}
					/>
				)}
				{kept.length > 0 && (
					<>
						<h2 id={label} className="font-semibold text-[15px] leading-none">
							{t("career.mail.read")}
						</h2>
						<KeptList
							rows={kept}
							list={keptList}
							label={label}
							open={open.id}
							onOpen={(message) =>
								pick({
									message,
									position: kept.find(({ id }) => id === message)?.position,
								})
							}
							onMore={readMore}
						/>
					</>
				)}
			</div>
		</div>
	);
}

type Rows = ReturnType<typeof useRows>;
type WaitingRow = Rows["waiting"][number];
type KeptRow = Rows["kept"][number];

/**
 * What is open: a decision, waiting or over, is its card (#2090), and the rest
 * always the same `Message`, or the reader would not hear the next one.
 */
function Opened({
	urgent,
	read,
	question,
	title,
	onAnswered,
}: {
	urgent: WaitingRow | undefined;
	read: KeptRow | undefined;
	question: OpenDilemma | null;
	/** That of a decision that is over. */
	title: Ref<HTMLHeadingElement>;
	onAnswered: (id: string) => void;
}) {
	if (urgent?.isDecision) {
		const { id } = urgent;
		// Read apart, it may come later or leave before its message.
		if (question?.id !== id) return <div className="bg-panel" />;
		return (
			<OpenDecision question={question} onAnswered={() => onAnswered(id)} />
		);
	}
	if (urgent) return <Message {...urgent} oldTeam={null} isOfNow />;
	if (!read?.decision) return read && <Message {...read} />;
	const { decision, date, isOfNow, oldTeam } = read;
	return (
		<ClosedDecision told={decision} isOfNow={isOfNow} ref={title}>
			<p className="mt-auto flex items-center gap-2 text-[15px] text-muted">
				<CalendarDays aria-hidden="true" className="size-[18px]" />
				{date}
				{oldTeam !== null && <Crest club={oldTeam} className="h-6 w-8" />}
			</p>
		</ClosedDecision>
	);
}

/**
 * The message on show: the one picked or the most urgent. A decision just
 * answered stays, now closed, and takes the focus of the button that is gone.
 */
function useOpened({ waiting, kept }: Rows, message: string | undefined) {
	const [answered, setAnswered] = useState<string | null>(null);
	const title = useRef<HTMLHeadingElement>(null);
	// What it was while it waited begins the id it is kept with.
	const closed =
		answered === null
			? undefined
			: kept.find(({ id }) => id.startsWith(`${answered}@`));
	const isClosed = closed !== undefined;
	useEffect(() => {
		if (isClosed) title.current?.focus();
	}, [isClosed]);
	const picked = ({ id }: { id: string }) => id === message;
	const urgent =
		waiting.find(picked) ?? (kept.some(picked) ? undefined : waiting[0]);
	return {
		urgent: isClosed ? undefined : urgent,
		read: closed ?? kept.find(picked) ?? kept[0],
		title,
		setAnswered,
	};
}

/** Reads an older page and leaves the focus on its first message. */
function useOlder(count: number, more: (() => void) | undefined) {
	const list = useRef<HTMLUListElement>(null);
	const from = useRef<number | null>(null);
	useEffect(() => {
		if (from.current === null || count <= from.current) return;
		list.current?.children[from.current]?.querySelector("button")?.focus();
		from.current = null;
	}, [count]);
	return {
		list,
		readMore:
			more &&
			(() => {
				from.current = count;
				more();
			}),
	};
}
