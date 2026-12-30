import {GOVERNANCE_MIN_QUORUM, NETWORK} from "../constants";

export interface MasternodeStatsRow {
  masternodes_total_count?: string | number | null;
  regular_masternodes_count?: string | number | null;
  regular_enabled_masternodes?: string | number | null;
}

export default class MasternodeStats {
  total: number | null;
  regular: number | null;
  regularDisabled: number | null;
  regularEnabled: number | null;
  requiredProposalVotes: number | null;

  constructor(total?: number, regular?: number, regularDisabled?: number, regularEnabled?: number, requiredProposalVotes?: number) {
    this.total = total ?? null;
    this.regular = regular ?? null;
    this.regularDisabled = regularDisabled ?? null;
    this.regularEnabled = regularEnabled ?? null;
    this.requiredProposalVotes = requiredProposalVotes ?? null;
  }

  static fromRow({masternodes_total_count, regular_masternodes_count, regular_enabled_masternodes}: MasternodeStatsRow): MasternodeStats {
    const regularCount = Number(regular_masternodes_count ?? 0);
    const regularEnabledCount = Number(regular_enabled_masternodes ?? 0);

    // GoByte: nAbsVoteReq = max(nGovernanceMinQuorum, nMnCount / 10)
    const minQuorum = GOVERNANCE_MIN_QUORUM[NETWORK] ?? 1;
    const requiredProposalVotes = regularEnabledCount > 0
      ? Math.max(minQuorum, Math.floor(regularEnabledCount / 10))
      : minQuorum;

    return new MasternodeStats(
      Number(masternodes_total_count ?? 0),
      regularCount,
      regularCount - regularEnabledCount,
      regularEnabledCount,
      requiredProposalVotes,
    );
  }
}
