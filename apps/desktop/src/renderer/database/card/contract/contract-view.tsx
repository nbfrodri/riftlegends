import {
	DECISION_FACTORS,
	PLAYER_PERSONALITIES,
} from "@rift-legends/contracts";
import { useRef } from "react";
import { useActiveSeason } from "../../../competition/active-season";
import { CoreErrorMessage } from "../../../core";
import type { DatabasePlayer } from "../../database-filters";
import type { Member } from "../../staff-table";
import {
	type ContractFile,
	type ContractRead,
	type Reason,
	type StaffCrew,
	usePlayerContract,
	useStaffContract,
} from "./contract-data";
import { ContractTalks } from "./contract-talks";
import { ContractTerms } from "./contract-terms";
import { Options, type OptionsProps } from "./options";
import { Scene } from "./scene";
import { type TalksOf, useTalks } from "./talks";

// The contract in the card of a player (plan 17, F1 to F3; #1885) or of someone
// of the staff (plan 29, hiring, U2; #1944): on the left what they mind of the
// user's club and beside it their contract and what they cost, or the detail of
// what the wheel lights. With something to answer, the view is of that instead
// (#1620).

export function PlayerContract({
	player,
	players,
	first,
}: {
	player: DatabasePlayer;
	players: readonly DatabasePlayer[];
	/** The offer to start on, when there are several. */
	first?: string | undefined;
}) {
	return (
		<ContractView
			contract={usePlayerContract(player, players)}
			under={useTalks({ player: player.id })}
			first={first}
		/>
	);
}

export function StaffContract({
	member,
	...crew
}: { member: Member } & StaffCrew) {
	const { file, error } = useStaffContract(member, crew);
	// Hired, they have another post, which is another question: meanwhile the
	// view stays, with what came of the offer.
	const last = useRef(file);
	if (file) last.current = file;
	return (
		<ContractView
			contract={{ file: last.current, error }}
			under={useTalks({ staff: member.id })}
		/>
	);
}

function ContractView({
	contract,
	under: { talks, error },
	first,
}: {
	contract: ContractRead;
	/** What is under way with them. */
	under: TalksOf;
	first?: string | undefined;
}) {
	const season = useActiveSeason().data;
	const failed = contract.error ?? error;
	if (failed) return <CoreErrorMessage error={failed} />;
	const { file } = contract;
	if (!file || !talks || !season) return null;
	return (
		<ContractTalks
			key={file.person.id}
			file={file}
			talks={talks}
			season={season}
			first={first}
		>
			{(props) => <Still {...props} file={file} />}
		</ContractTalks>
	);
}

/** What they mind without anybody to compare: only how much. */
const unweighed = ({ person }: ContractFile): Reason[] => {
	const { weights } =
		PLAYER_PERSONALITIES[
			person.kind === "player" ? person.market.personality : "balanced"
		];
	return DECISION_FACTORS.map((factor) => ({
		factor,
		weight: weights[factor],
		effect: 0,
		estimated: false,
	}));
};

/** With nothing to answer. */
function Still(
	props: Omit<OptionsProps, "club"> & { readonly titleId: string },
) {
	const { file, titleId } = props;
	const { club } = file;
	return (
		<>
			<Scene
				file={file}
				reasons={club?.outlook.reasons ?? unweighed(file)}
				titleId={titleId}
			>
				<ContractTerms file={file} />
			</Scene>
			{club && <Options {...props} club={club} />}
		</>
	);
}
