import {BlockStatsRPC, MasternodePaymentsRPC} from "../dashcoreRPC";
import {NETWORK} from "../constants";
import {masternodePayment} from "../gobyte";
import {Coinbase} from "../types/block";

export default class BlockReward {
  height: number | null;
  subsidy: number | null;
  fees: number | null;
  miner: number | null;
  masternode: number | null;
  treasury: number | null;

  constructor(height?: number, subsidy?: number, fees?: number, miner?: number, masternode?: number, treasury?: number) {
    this.height = height ?? null;
    this.subsidy = subsidy ?? null;
    this.fees = fees ?? null;
    this.miner = miner ?? null;
    this.masternode = masternode ?? null;
    this.treasury = treasury ?? null;
  }

  static fromRPC({height, subsidy, totalfee}: BlockStatsRPC, payments: MasternodePaymentsRPC | undefined, {total, superblock, outputs}: Coinbase): BlockReward {
    const masternode = payments != null
      ? payments.masternodes.reduce((acc, mn) => acc + mn.amount, 0)
      : BlockReward.masternodeShare(height, subsidy + totalfee, outputs);

    return new BlockReward(height, subsidy, totalfee, subsidy + totalfee - masternode, masternode, superblock ? Math.max(total - subsidy - totalfee, 0) : 0);
  }

  /**
   * GoByte Core 0.16 has no `masternode payments`, so the share is computed
   * from the consensus rule and only counted if the coinbase really paid it,
   * in one output or split between the owner and the operator. Blocks without
   * a masternode to pay, such as those around DIP3 activation, left it to the
   * miner.
   */
  private static masternodeShare(height: number, reward: number, outputs: number[]): number {
    const expected = masternodePayment(height, reward, NETWORK);
    const paid = outputs.some((amount, i) =>
      amount === expected || outputs.some((other, j) => j > i && amount + other === expected));

    return expected > 0 && paid ? expected : 0;
  }
}
