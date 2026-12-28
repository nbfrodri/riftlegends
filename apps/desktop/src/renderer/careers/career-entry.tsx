import {
	createContext,
	type ReactNode,
	type RefObject,
	use,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../draft/team-crest";
import { formatGameDate } from "./fact";

// #1490: entering a career («Abrir», «Continuar», «Nueva carrera», importing
// or restoring) covers the app with a loading screen in the look of the
// startup one, until the career's home is ready to paint. It shows only what
// is known of the career; a refusal takes it away and leaves the screen it
// came from with its error.

/** What the loading screen knows of the career; every part may be missing. */
export interface CareerShown {
	readonly name?: string | undefined;
	readonly team?: string | undefined;
	readonly teamName?: string | undefined;
	readonly season?: number | undefined;
	/** The game date, `YYYY-MM-DD`. */
	readonly gameDate?: string | undefined;
	/** Opening migrates the career to this version of the game. */
	readonly updating?: boolean | undefined;
	/** A copy is taking the career's place, before it opens (#1978). */
	readonly restoring?: boolean | undefined;
}

interface CareerEntryApi {
	/** Whether the screen covers the app. */
	readonly visible: boolean;
	/** Shows the screen, or what it now knows of the career, if anything new. */
	show(career?: CareerShown): void;
	/** Takes the screen away and focuses `target`, else what had the focus. */
	hide(target?: HTMLElement | null): void;
}

const noEntry: CareerEntryApi = {
	visible: false,
	show: () => {},
	hide: () => {},
};

const CareerEntryContext = createContext<CareerEntryApi>(noEntry);

export const useCareerEntry = () => use(CareerEntryContext);

/**
 * Takes the loading screen away once the screen that ends the entry is
 * `ready`, and focuses its `heading` if it has one.
 */
export function useCareerEntered(
	ready: boolean,
	heading?: RefObject<HTMLElement | null>,
) {
	const { hide } = useCareerEntry();
	useEffect(() => {
		if (ready) hide(heading?.current);
	}, [ready, hide, heading]);
}

/**
 * How long a load runs before the screen shows (user's decision of 13-12):
 * a faster one never flashes it. Once shown, it has no minimum time.
 */
export const CAREER_ENTRY_DELAY_MS = 150;

export function CareerEntryProvider({ children }: { children: ReactNode }) {
	const [career, setCareer] = useState<CareerShown | null>(null);
	const [visible, setVisible] = useState(false);
	const entering = useRef(false);
	const shownNow = useRef(false);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const focusBack = useRef<Element | null>(null);
	const screen = useRef<HTMLElement>(null);

	const show = useCallback((career?: CareerShown) => {
		if (!entering.current) {
			entering.current = true;
			focusBack.current = document.activeElement;
			timer.current = setTimeout(() => {
				shownNow.current = true;
				setVisible(true);
			}, CAREER_ENTRY_DELAY_MS);
		}
		setCareer((shown) => career ?? shown ?? {});
	}, []);
	const hide = useCallback((target?: HTMLElement | null) => {
		if (!entering.current) return;
		entering.current = false;
		clearTimeout(timer.current);
		setCareer(null);
		if (shownNow.current) {
			// The screen had the focus: it goes back once the screen is gone.
			shownNow.current = false;
			if (target) focusBack.current = target;
			setVisible(false);
			return;
		}
		// Never shown: the focus never moved.
		focusBack.current = null;
		target?.focus();
	}, []);
	useEffect(() => () => clearTimeout(timer.current), []);
	const api = useMemo(() => ({ visible, show, hide }), [visible, show, hide]);

	useLayoutEffect(() => {
		if (visible) {
			screen.current?.focus();
			return;
		}
		const target = focusBack.current;
		focusBack.current = null;
		if (target instanceof HTMLElement && target.isConnected) target.focus();
	}, [visible]);

	return (
		<CareerEntryContext value={api}>
			<div inert={visible} className="contents">
				{children}
			</div>
			{visible && career && <CareerEntryScreen ref={screen} career={career} />}
		</CareerEntryContext>
	);
}

function CareerEntryScreen({
	ref,
	career,
}: {
	ref: RefObject<HTMLElement | null>;
	career: CareerShown;
}) {
	const { t, i18n } = useTranslation();
	const name = career.name || career.teamName;
	const season = career.season ?? yearOf(career.gameDate);
	const activity = career.restoring
		? "careers.backups.restoring"
		: career.updating
			? "careerEntry.updating"
			: "careerEntry.opening";
	return (
		<section
			ref={ref}
			role="status"
			aria-label={t("careerEntry.label")}
			tabIndex={-1}
			className="startup-screen absolute inset-x-0 top-8 bottom-0 z-10 grid place-items-center bg-canvas p-gutter outline-none"
		>
			<div className="w-full max-w-md border border-line bg-panel p-8">
				<div className="flex min-h-12 items-center gap-4">
					{career.team && (
						<span aria-hidden="true" className="shrink-0">
							<TeamCrest
								id={career.team}
								name={career.teamName ?? ""}
								className="h-12 w-16"
							/>
						</span>
					)}
					<div className="min-w-0">
						{name && (
							<p className="truncate font-bold font-display text-3xl leading-tight tracking-heading">
								{name}
							</p>
						)}
						{(season !== undefined || career.gameDate) && (
							<p className="mt-1 flex gap-3 text-muted">
								{season !== undefined && (
									<span>{t("careerEntry.season", { year: season })}</span>
								)}
								{career.gameDate && (
									<span>{formatGameDate(i18n.language, career.gameDate)}</span>
								)}
							</p>
						)}
					</div>
				</div>
				<div className="mt-6 border-line border-t pt-5">
					<p className="font-semibold">{t(activity)}</p>
					{/* Activity, not progress: three marks that pulse in turn, so a
					    still never reads as a share done (#1490). */}
					<div aria-hidden="true" className="mt-3 flex gap-1.5">
						<span className="career-entry-mark size-2 bg-action" />
						<span className="career-entry-mark size-2 bg-action" />
						<span className="career-entry-mark size-2 bg-action" />
					</div>
				</div>
			</div>
		</section>
	);
}

/**
 * The season of a game date. From November on it can be the year's or the next,
 * whose offseason has opened (plan 17, W7): only the career itself knows.
 */
const yearOf = (iso: string | undefined) =>
	iso && Number(iso.slice(5, 7)) < 11 ? Number(iso.slice(0, 4)) : undefined;
