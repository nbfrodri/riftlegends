import type { DrawView } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import type { TeamNames } from "../bracket/bracket-card";
import { competitionLogoId, competitionName } from "../names";
import {
	drawnAt,
	lastStep,
	relaxedByDestination,
	slotsAt,
} from "./ceremony-model";
import { Destination, OriginPot } from "./ceremony-parts";
import {
	originName,
	reasonText,
	ruleText,
	stageTo,
	stepText,
} from "./ceremony-text";
import { useDrawBall } from "./draw-ball";
import { DrawStage, type StageShow } from "./draw-stage";

// The draw ceremony (plan 33, #713): pots or tiers on the left, groups or
// first-round series on the right, one ball per «Next». A step that breaks a
// rule says why and marks its destination with the warning border (D2). No
// sound (D3); each ball travels from its pot to its slot (#714).

/** Where the ceremony was opened from: the advance continues, the hub closes. */
export type CeremonyEnd = "continue" | "close";

export interface CeremonyNames {
	team: (id: string) => TeamNames;
	/** «Grupo A», or the name of a first-round series. */
	destination: (id: string) => string;
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function DrawCeremony({
	competition,
	draw,
	names,
	pots = false,
	stage,
	end,
	onClose,
}: {
	competition: string;
	draw: DrawView;
	names: CeremonyNames;
	/** A bracket drawn from pots, not tiers: round 1 of the Worlds Swiss (#717). */
	pots?: boolean;
	/** The stage name, when the competition has more than one draw (#825). */
	stage?: string | undefined;
	end: CeremonyEnd;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const nextButton = useRef<HTMLButtonElement>(null);
	const endButton = useRef<HTMLButtonElement>(null);
	const pressedBackdrop = useRef(false);
	const [placed, setPlaced] = useState(0);
	const [skipped, setSkipped] = useState(false);
	const fromPots = pots || draw.kind === "groups";
	const total = draw.steps.length;
	const done = placed >= total;
	const ball = useDrawBall(dialog, placed);

	useEffect(() => {
		const current = dialog.current;
		const previous = document.activeElement;
		current?.showModal();
		nextButton.current?.focus({ preventScroll: true });
		return () => {
			current?.close();
			if (previous instanceof HTMLElement)
				previous.focus({ preventScroll: true });
		};
	}, []);
	useEffect(() => {
		if (done) endButton.current?.focus({ preventScroll: true });
	}, [done]);

	const slots = useMemo(() => slotsAt(draw, placed), [draw, placed]);
	const drawn = useMemo(() => drawnAt(draw, placed), [draw, placed]);
	const reasons = useMemo(() => relaxedByDestination(draw), [draw]);
	const last = lastStep(draw, placed);
	const name = (id: string | null) =>
		id ? names.team(id).name : t("competition.ceremony.empty");
	const origin = (number: number) => {
		const found = draw.origins.find((o) => o.number === number);
		return found ? originName(t, fromPots, found) : String(number);
	};
	const lastText =
		last &&
		stepText(t, draw, {
			origin: origin(last.origin),
			team: name(last.team),
			destination: names.destination(last.destination),
		});
	const stepReasons = done ? [] : (last?.relaxed ?? []);
	const result = () =>
		draw.destinations
			.map(({ id }) =>
				t("competition.ceremony.result", {
					destination: names.destination(id),
					teams: (slots.get(id) ?? []).map(name).join(", "),
				}),
			)
			.join(". ");
	const announcement = skipped
		? `${t("competition.ceremony.done")}. ${result()}`
		: lastText
			? [lastText, ...(last?.relaxed ?? []).map((r) => reasonText(t, r))].join(
					". ",
				)
			: "";

	const next = () => {
		ball.draw(draw.steps[placed]?.team);
		setPlaced((n) => Math.min(n + 1, total));
	};
	const skip = () => {
		ball.finish();
		setPlaced(total);
		setSkipped(true);
	};
	const kindTitle = t(`competition.ceremony.title.${draw.kind}`);
	const title = stage
		? t("competition.ceremony.titleStage", { title: kindTitle, stage })
		: kindTitle;
	const competitionText = competitionName(t, competition);
	const upcoming = draw.steps[placed];
	const stageShow: StageShow =
		skipped || !(last || upcoming)
			? {
					kind: "done",
					logo: competitionLogoId(competition),
					competition: competitionText,
					text: t("competition.ceremony.done"),
				}
			: last
				? {
						kind: "team",
						id: last.team,
						team: names.team(last.team),
						origin: origin(last.origin),
						to: stageTo(t, draw, names.destination(last.destination)),
					}
				: {
						kind: "next",
						origin: origin(upcoming?.origin ?? 1),
						caption: t("competition.ceremony.stage.next"),
					};
	const stageReasons = skipped
		? []
		: (last?.relaxed ?? []).map((rule) => reasonText(t, rule));

	return (
		<dialog
			ref={dialog}
			aria-label={t("competition.ceremony.label", {
				title,
				competition: competitionText,
			})}
			onCancel={(event) => event.preventDefault()}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					if (done) onClose();
					else skip();
				} else if (
					(event.key === "Enter" || event.key === " ") &&
					!(event.target instanceof HTMLButtonElement) &&
					!done
				) {
					event.preventDefault();
					next();
				}
			}}
			onPointerDown={(event) => {
				pressedBackdrop.current = event.target === event.currentTarget;
			}}
			onClick={(event) => {
				if (
					end === "close" &&
					pressedBackdrop.current &&
					event.target === event.currentTarget
				)
					onClose();
			}}
			className="m-auto max-h-[min(92dvh,820px)] w-[min(94vw,1360px)] max-w-none overflow-hidden border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="flex flex-col">
				<header className="flex items-center gap-[clamp(12px,1.4vw,20px)] border-line border-b px-[clamp(18px,2vw,36px)] py-[clamp(10px,1.8vh,20px)]">
					<LeagueLogo
						id={competitionLogoId(competition)}
						name={competitionText}
						className="size-[clamp(32px,5.6vh,52px)]"
					/>
					<div className="min-w-0">
						<h2 className="font-bold font-display text-[clamp(20px,3.4vh,32px)] uppercase leading-none tracking-heading">
							{title}
						</h2>
						<p className="mt-[clamp(4px,0.8vh,8px)] text-[clamp(13px,1.9vh,16px)] text-muted">
							{ruleText(t, draw, fromPots)}
						</p>
					</div>
				</header>
				<div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-[clamp(14px,1.6vw,28px)] px-[clamp(18px,2vw,36px)] py-[clamp(8px,1.4vh,22px)]">
					<section
						aria-label={t(
							`competition.ceremony.origins.${fromPots ? "pots" : "tiers"}`,
						)}
						className="flex min-w-0 flex-col gap-[clamp(4px,0.8vh,10px)]"
					>
						{draw.origins.map((row) => (
							<OriginPot
								key={row.number}
								title={originName(t, fromPots, row)}
								size={row.teams.length}
								teams={row.teams
									.filter((id) => !drawn.has(id))
									.map((id) => ({ id, team: names.team(id) }))}
								active={!done && draw.steps[placed]?.origin === row.number}
								emptyText={t("competition.ceremony.potDone")}
							/>
						))}
					</section>
					<DrawStage show={stageShow} reasons={stageReasons} />
					<section className="grid min-w-0 grid-cols-2 content-start gap-[clamp(6px,1.1vh,10px)]">
						{draw.destinations.map(({ id }) => {
							const row = slots.get(id) ?? [];
							const warned = done
								? reasons.get(id)
								: last?.destination === id && stepReasons.length
									? stepReasons
									: undefined;
							return (
								<Destination
									key={id}
									kind={draw.kind}
									title={names.destination(id)}
									slots={row}
									label={(team) => (team ? names.team(team) : undefined)}
									emptyText={t("competition.ceremony.empty")}
									seriesLabel={t("competition.ceremony.seriesTeams", {
										series: names.destination(id),
										a: name(row[0] ?? null),
										b: name(row[1] ?? null),
									})}
									lastTeam={
										!skipped && last?.destination === id ? last.team : undefined
									}
									warned={warned}
									reasons={
										done ? (warned ?? []).map((r) => reasonText(t, r)) : []
									}
								/>
							);
						})}
					</section>
				</div>
				<footer className="flex items-center gap-[clamp(14px,1.6vw,28px)] border-line border-t px-[clamp(18px,2vw,36px)] py-[clamp(10px,1.8vh,18px)]">
					<div aria-hidden="true" className="min-w-0 flex-1 text-[15px]">
						<p className="truncate">{skipped ? null : lastText}</p>
						{stepReasons.map((rule) => (
							<p key={rule} className="truncate text-[13px] text-warn">
								{reasonText(t, rule)}
							</p>
						))}
					</div>
					<p className="shrink-0 text-muted tabular-nums">
						{placed === 0
							? t("competition.ceremony.ready", { total })
							: t("competition.ceremony.count", { n: placed, total })}
					</p>
					{done ? (
						<Button ref={endButton} onClick={onClose}>
							{t(`competition.ceremony.${end}`)}
						</Button>
					) : (
						<div className="flex shrink-0 gap-2">
							{total - placed > 1 && (
								<Button variant="secondary" onClick={skip}>
									{t("competition.ceremony.skip")}
								</Button>
							)}
							<Button ref={nextButton} onClick={next}>
								{t("competition.ceremony.next")}
							</Button>
						</div>
					)}
					<p role="status" aria-live="polite" className="sr-only">
						{announcement}
					</p>
				</footer>
			</div>
		</dialog>
	);
}
