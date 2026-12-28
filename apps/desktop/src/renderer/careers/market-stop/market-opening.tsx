import type { ContentDatabase } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { CoreErrorMessage } from "../../core";
import type { DatabasePlayer } from "../../database/database-filters";
import { PostIcon } from "../../database/staff-person";
import { useMarketOverview, useMarketRows } from "../../market/market-data";
import { Limit, Posts } from "../../market/market-header";
import { useMoney } from "../../money";
import { type Contracted, useContractYears } from "../contract-people";
import { useFinanceDetails } from "../finance-details";
import { seasonFlow } from "../finance-flow";
import { useFinances } from "../finances";
import { type FaceDetail, Faces, type OpenFace } from "./faces";
import { Part } from "./stop-talks";

/** As many faces as fit in one row. */
const SHOWN = 10;

interface OpeningProps {
	readonly session: number;
	readonly teamName: (team: string) => string;
	readonly content: ContentDatabase;
	readonly players: readonly DatabasePlayer[];
	readonly onOpen: OpenFace;
}

type Finances = NonNullable<ReturnType<typeof useFinances>["data"]>;
type Overview = NonNullable<ReturnType<typeof useMarketOverview>["data"]>;

/** What there is to work with as the market opens (plan 17, P8). */
export function MarketOpening(props: OpeningProps) {
	const { t } = useTranslation();
	const finances = useFinances(props.session);
	const overview = useMarketOverview();
	const error = finances.error ?? overview.error;
	if (error) return <CoreErrorMessage error={error} />;
	if (!finances.data || !overview.data)
		return <p role="status">{t("draft.loading")}</p>;
	return (
		<>
			<Means finances={finances.data} overview={overview.data} />
			<Ending {...props} finances={finances.data} />
			<Free {...props} />
		</>
	);
}

/** The money and the posts of the staff that are empty. */
function Means({
	finances,
	overview,
}: {
	finances: Finances;
	overview: Overview;
}) {
	const details = useFinanceDetails(finances, seasonFlow(finances));
	return (
		<div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 *:bg-canvas">
			<Limit limit="transfers" usable {...{ finances, details }} />
			<Limit limit="wages" usable {...{ finances, details }} />
			<Posts posts={overview.posts} />
		</div>
	);
}

/** Whose contract with the user's club ends this season. */
function Ending({
	finances: { team, season, contracts },
	teamName,
	content,
	onOpen,
}: OpeningProps & { finances: Finances }) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const years = useContractYears({ team, contracts, database: content });
	const people = years.find((year) => year.season === season)?.people ?? [];
	if (!people.length) return null;
	const face = ({
		id,
		name,
		post,
		icon,
		contract,
	}: Contracted): FaceDetail => ({
		person: { id, handle: name, team, teamName: teamName(team) },
		kind: "player" in contract ? "player" : "staff",
		icon:
			"role" in icon ? (
				<GameRoleIcon role={icon.role} size={16} />
			) : (
				<PostIcon post={icon.post} position={icon.position} />
			),
		post,
		figure: short(contract.salary),
		detail: t("market.talks.yearly", { amount: money(contract.salary) }),
	});
	return (
		<Part
			title={t("career.finances.endsNow")}
			note={t("career.market.endsNote")}
		>
			<Faces
				label={t("career.finances.endsNow")}
				onOpen={onOpen}
				faces={people.map(face)}
			/>
		</Part>
	);
}

/** The best without a team who would take no import slot. */
function Free({ players, onOpen }: OpeningProps) {
	const { t } = useTranslation();
	const { rows } = useMarketRows(players);
	const free = rows
		.filter(
			({ market }) =>
				market?.status === "free" && market.residency.status !== "import",
		)
		.sort((a, b) => b.level - a.level);
	if (!free.length) return null;
	return (
		<Part
			title={t("career.market.free")}
			note={t("career.market.freeNote", { count: free.length })}
		>
			<Faces
				label={t("career.market.free")}
				onOpen={onOpen}
				faces={free.slice(0, SHOWN).map((player) => ({
					person: player,
					kind: "player",
					icon: <GameRoleIcon role={player.role} size={16} />,
					post: t(`market.role.${player.role}`),
					figure: `${player.level}`,
					detail: t("career.market.level", { level: player.level }),
				}))}
			/>
		</Part>
	);
}
