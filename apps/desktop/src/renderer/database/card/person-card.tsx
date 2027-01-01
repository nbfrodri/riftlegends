import {
	SearchSelect,
	type SearchSelectGroup,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, type RefObject, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { levelColor, levelOf } from "../../level-scale";
import { PostIcon } from "../staff-person";
import { CardFrame } from "./card-frame";
import type { Chart } from "./chart";
import { PersonCrest, PersonPhoto } from "./person-photo";
import { Portrait, type Subject } from "./portrait";
import { middleSetting, Versus } from "./versus";
import { ProfileView, WheelView } from "./views";

// The card of a player or of someone of the staff (#2002): their portrait and
// a view of them or, against somebody else, both portraits and what goes
// between.

export type PersonView =
	"profile" | "attributes" | "stats" | "career" | "contract";

/** Whoever the person is compared with: somebody, or an average. */
interface Compared {
	readonly name: string;
	readonly subject?: Subject | undefined;
}

interface PersonCardProps {
	subject: Subject;
	compared: Compared | undefined;
	label: string;
	closeLabel: string;
	searchLabel: string;
	trigger: HTMLElement | null;
	/** Gets the focus back when the trigger is gone. */
	fallback?: RefObject<HTMLElement | null> | undefined;
	onClose: () => void;
	options: {
		groups: SearchSelectGroup[];
		suggestions?: SearchSelectGroup[];
	};
	compareId: string;
	onCompare: (id: string) => void;
	views: readonly PersonView[];
	view: PersonView;
	onView: (view: PersonView) => void;
	attributes: Chart;
	/** Wraps the chart of the stats, which has its own queries. */
	stats?: (draw: (chart: Chart) => ReactNode) => ReactNode;
	/** His life year by year, only of a player (plan 27, #1724). */
	career?: ReactNode;
	/** The view of the contract, only in a career (J4). */
	contract?: ReactNode;
	/** Beside the wheel of the profile; nothing outside a career. */
	worth: ReactNode;
	/** Under what they are worth. */
	facts?: ReactNode;
	/** Under the profile. */
	below: ReactNode;
	/** Under the comparison, a row for each thing of both. */
	rows: ReactNode;
}

/** A person in the comparison search: crest, name, team and rating (#858). */
export const compareItem = (other: Subject["person"]): SearchSelectItem => ({
	value: other.id,
	label: other.handle,
	icon: other.team && <PersonCrest person={other} className="size-4" />,
	detail: <PlaceAndLevel place={other.teamName} level={other.level} />,
});

/** One of the user's club (#2252): with their photo and what they do there. */
export const ownItem = (
	{ kind, person }: Subject,
	place: string,
): SearchSelectItem => ({
	...compareItem(person),
	photo: <PersonPhoto person={person} kind={kind} className="h-9 w-8" />,
	detail: <PlaceAndLevel place={place} level={person.level} />,
});

const PlaceAndLevel = ({ place, level }: { place: string; level: number }) => (
	<>
		{place}{" "}
		<span
			className={cn("font-semibold tabular-nums", levelColor[levelOf(level)])}
		>
			{level}
		</span>
	</>
);

export function PersonCard(props: PersonCardProps) {
	const { subject, compared, label, closeLabel, trigger, fallback, onClose } =
		props;
	const middle = useSyncExternalStore(middleSetting.subscribe, () =>
		middleSetting.get(),
	);
	const swatches = compared && middle === "wheel";
	return (
		<CardFrame
			label={label}
			closeLabel={closeLabel}
			trigger={trigger}
			fallback={fallback}
			onClose={onClose}
		>
			{(close) => (
				<>
					<Portrait
						subject={subject}
						size={compared ? "half" : "whole"}
						swatch={swatches ? "bg-action" : undefined}
						heading
					/>
					<div
						className={cn(
							"flex min-w-0 flex-1 flex-col py-5",
							compared ? "gap-3 px-5" : "gap-4 pr-5 pl-6",
						)}
					>
						<div className="flex items-center gap-3">
							<Controls {...props} />
							{compared ? <MiddleSwitch /> : close}
						</div>
						<Body {...props} />
					</div>
					{compared && (
						<Opposite
							compared={compared}
							swatch={swatches ? "bg-warn" : undefined}
							close={close}
						/>
					)}
				</>
			)}
		</CardFrame>
	);
}

/** Two compared have no profile nor contract, and an average has no stats. */
const isCompared = (view: PersonView, { subject }: Compared) =>
	view === "attributes" || (view === "stats" && subject !== undefined);

const comparedView = ({ view }: PersonCardProps, compared: Compared) =>
	isCompared(view, compared) ? view : "attributes";

function Controls(props: PersonCardProps) {
	const { t } = useTranslation();
	const { compared, options, compareId, onCompare, searchLabel } = props;
	const views = compared
		? props.views.filter((view) => isCompared(view, compared))
		: props.views;
	const names = {
		profile: t("card.profile"),
		attributes: t("database.card.attributes"),
		stats: t("database.card.stats"),
		career: t("card.career"),
		contract: t("card.contract"),
	};
	return (
		<>
			{views.length > 1 && (
				<SegmentedControl
					label={t("database.card.view")}
					value={compared ? comparedView(props, compared) : props.view}
					onChange={props.onView}
					options={views.map((value) => ({ value, label: names[value] }))}
					className="shrink-0 text-[14px]"
				/>
			)}
			<div
				className={cn(
					"flex min-w-0 items-center gap-2 text-[14px]",
					compared ? "flex-1" : "ml-auto w-[262px]",
				)}
			>
				{!compared && (
					<span aria-hidden="true" className="shrink-0 text-muted">
						{t("playerRadar.compare")}
					</span>
				)}
				<SearchSelect
					label={t("playerRadar.compare")}
					searchLabel={searchLabel}
					empty={t("database.filters.noMatch")}
					groups={options.groups}
					suggestions={options.suggestions}
					value={compareId}
					onChange={onCompare}
					className="min-w-0 flex-1"
				/>
			</div>
		</>
	);
}

function MiddleSwitch() {
	const { t } = useTranslation();
	const middle = useSyncExternalStore(middleSetting.subscribe, () =>
		middleSetting.get(),
	);
	return (
		<SegmentedControl
			label={t("card.compare.middle")}
			value={middle}
			onChange={middleSetting.set}
			options={[
				{ value: "bars", label: t("card.compare.bars") },
				{ value: "wheel", label: t("card.compare.wheel") },
			]}
			className="shrink-0 text-[14px]"
		/>
	);
}

function Body(props: PersonCardProps) {
	const { subject, compared, attributes, stats } = props;
	const name = subject.person.handle;
	const hub = <Work subject={subject} />;
	const view = compared ? comparedView(props, compared) : props.view;
	if (view === "profile")
		return (
			<ProfileView
				chart={attributes}
				name={name}
				hub={hub}
				worth={props.worth}
				facts={props.facts}
				below={props.below}
			/>
		);
	if (view === "career") return props.career;
	if (view === "contract") return props.contract;
	const draw = (chart: Chart) =>
		compared ? (
			<Between
				chart={chart}
				names={[name, compared.name]}
				hub={
					chart.kind === "attributes" ? (
						<Levels own={subject} other={compared.subject} />
					) : (
						hub
					)
				}
			/>
		) : (
			<WheelView key={chart.kind} chart={chart} name={name} hub={hub} />
		);
	return (
		<>
			{view === "stats" && stats ? stats(draw) : draw(attributes)}
			{compared && (
				<div className="grid shrink-0 gap-3 border-line border-t pt-3.5">
					{props.rows}
				</div>
			)}
		</>
	);
}

function Between(props: Omit<Parameters<typeof Versus>[0], "middle">) {
	const middle = useSyncExternalStore(middleSetting.subscribe, () =>
		middleSetting.get(),
	);
	return <Versus {...props} middle={middle} />;
}

/** What the person does, for the hub of the wheel. */
const Work = ({ subject: { kind, person } }: { subject: Subject }) => (
	<span className="scale-150 text-muted">
		{kind === "player" ? (
			<GameRoleIcon role={person.role} size={24} />
		) : (
			<PostIcon post={person.knownRole.role} />
		)}
	</span>
);

const Levels = ({
	own,
	other,
}: {
	own: Subject;
	other: Subject | undefined;
}) => (
	<span className="grid gap-1.5 text-center font-bold font-display text-[27px] leading-none">
		<span className="text-action">{own.person.level}</span>
		{other && <span className="text-warn">{other.person.level}</span>}
	</span>
);

/** The other portrait; an average only has a name. */
function Opposite({
	compared: { name, subject },
	swatch,
	close,
}: {
	compared: Compared;
	swatch: string | undefined;
	close: ReactNode;
}) {
	if (subject)
		return (
			<Portrait subject={subject} size="half" swatch={swatch} close={close} />
		);
	return (
		<div className="relative grid w-[25%] shrink-0 place-items-center bg-surface px-5 text-center">
			<span className="absolute top-3 right-3">{close}</span>
			<p className="flex items-center gap-2.5 font-bold font-display text-[24px]">
				{swatch && (
					<i aria-hidden="true" className={cn("size-3.5 shrink-0", swatch)} />
				)}
				{name}
			</p>
		</div>
	);
}
