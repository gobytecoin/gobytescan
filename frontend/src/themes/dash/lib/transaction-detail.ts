import type { ApiTransaction, ApiVOut } from "@/lib/api/types";
import { txTypeNum } from "@/lib/transaction-types";

export function isPendingTransaction(transaction: ApiTransaction) {
  return (
    transaction.blockHeight == null &&
    !transaction.blockHash &&
    (transaction.confirmations ?? 0) <= 0
  );
}

export function hasInstantLock({ instantLock }: ApiTransaction) {
  return (
    instantLock === true ||
    (typeof instantLock === "string" && instantLock.length > 0)
  );
}

export function transactionAmount(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+$/.test(value)) return null;
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

export function outputStatus(output: ApiVOut) {
  const { scriptPubKeyASM, spentTxId, spentHeight } = output;
  if (scriptPubKeyASM?.startsWith("OP_RETURN")) return "unspendable";
  if (spentTxId === null) return "unspent";
  if (!spentTxId) return "unknown";
  return spentHeight === null ? "pending" : "spent";
}

function addAmount(total: number | null, amount: number | null) {
  if (total === null || amount === null) return null;
  const sum = total + amount;
  return Number.isSafeInteger(sum) ? sum : null;
}

export function outputSummary(outputs: ApiVOut[]) {
  const groups: Record<
    ReturnType<typeof outputStatus>,
    { count: number; amount: number | null }
  > = {
    spent: { count: 0, amount: 0 },
    unspent: { count: 0, amount: 0 },
    pending: { count: 0, amount: 0 },
    unspendable: { count: 0, amount: 0 },
    unknown: { count: 0, amount: 0 },
  };
  let total: number | null = 0;
  const transactions = new Set<string>();
  for (const output of outputs) {
    const status = outputStatus(output);
    const amount = transactionAmount(output.value);
    const group = groups[status];
    group.count++;
    group.amount = addAmount(group.amount, amount);
    total = addAmount(total, amount);
    if ((status === "spent" || status === "pending") && output.spentTxId) {
      transactions.add(output.spentTxId);
    }
  }
  return { groups, total, nextTransactions: transactions.size };
}

export function flowTarget(fragment: string, viewedAddress?: string) {
  if (/^(input|output)-\d+$/.test(fragment)) return { id: fragment };
  return { address: viewedAddress };
}

export function linkedFragment(input: boolean, index?: number | null) {
  if (index == null || !Number.isSafeInteger(index) || index < 0) return;
  return `${input ? "output" : "input"}-${index}`;
}

export function transactionTotals(transaction: ApiTransaction) {
  const type = txTypeNum(transaction.type);
  const coinbase =
    type === 5 ||
    transaction.vIn?.some(
      (input) => input.prevTxHash === null && input.vOutIndex === null,
    ) === true;
  const input =
    !coinbase && transaction.vIn?.length
      ? transaction.vIn.reduce<number | null>(
          (sum, item) => addAmount(sum, transactionAmount(item.amount)),
          0,
        )
      : null;
  const monetary = type !== 6;
  const summary =
    monetary && !transaction.extraPayload && transaction.vOut?.length
      ? outputSummary(transaction.vOut)
      : null;
  const output = summary
    ? summary.total
    : Array.isArray(transaction.vOut)
      ? transaction.vOut.reduce<number | null>(
          (sum, item) => addAmount(sum, transactionAmount(item.value)),
          0,
        )
      : null;
  const feeApplicable = !coinbase && monetary;
  const fee =
    feeApplicable &&
    type >= 0 &&
    type <= 4 &&
    input !== null &&
    output !== null &&
    input >= output
      ? input - output
      : null;
  return {
    input,
    output,
    fee,
    coinbase,
    monetary,
    feeApplicable,
    summary,
  };
}
