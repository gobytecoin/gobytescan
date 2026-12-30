import { Link } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-store";
import type { ReactNode } from "react";
import { Hint } from "@/components/ui/tooltip";
import type {
  ApiCbTxPayload,
  ApiExtraPayload,
  ApiProRegTxPayload,
  ApiProUpRegTxPayload,
  ApiProUpRevTxPayload,
  ApiProUpServTxPayload,
  ApiQcTxPayload,
} from "@/lib/api/types";
import { formatNumber, txTypeNum } from "@/lib/format";
import { payoutAddress } from "@/lib/payout-address";
import { appStore } from "@/lib/store";
import { CopyButton } from "@/themes/dash/components/copy-button";
import { InfoPopover } from "@/themes/dash/components/info-popover";
import {
  DetailRow as PayloadRow,
  TransactionCard,
} from "@/themes/dash/components/transaction-card";
import { transactionAmount } from "@/themes/dash/lib/transaction-detail";

const REVOCATION_REASONS: Record<number, string> = {
  0: "Not specified",
  1: "Termination of service",
  2: "Compromised keys",
  3: "Change of keys",
};

function countBitsSet(hex: string | null | undefined): number {
  if (!hex) return 0;
  let count = 0;
  const lookup = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
  for (let i = 0; i < hex.length; i++) {
    const v = Number.parseInt(hex[i], 16);
    if (Number.isFinite(v)) count += lookup[v] ?? 0;
  }
  return count;
}

interface ExtraPayloadCardProps {
  blockHeight?: number;
  txType: string | number | null | undefined;
  payload: ApiExtraPayload | null | undefined;
}

export function ExtraPayloadCard({
  txType,
  payload,
  blockHeight,
}: ExtraPayloadCardProps) {
  if (!payload) return null;
  const typeNum = txTypeNum(txType);
  return (
    <TransactionCard
      title="Payload"
      headerEnd={
        "version" in payload &&
        payload.version != null &&
        `Version ${payload.version}`
      }
    >
      {"proTxHash" in payload && (
        <PayloadRow label="ProTxHash">
          <TxHashLink hash={payload.proTxHash} />
        </PayloadRow>
      )}
      {renderPayloadBody(typeNum, payload, blockHeight)}
    </TransactionCard>
  );
}

function renderPayloadBody(
  txType: number,
  payload: ApiExtraPayload,
  blockHeight?: number,
) {
  if ("raw" in payload)
    return (
      <PayloadRow label="Raw" description="Raw payload">
        <HexValue value={payload.raw} />
      </PayloadRow>
    );
  switch (txType) {
    case 1:
      return <ProRegTxBody p={payload as ApiProRegTxPayload} />;
    case 2:
      return <ProUpServTxBody p={payload as ApiProUpServTxPayload} />;
    case 3:
      return <ProUpRegTxBody p={payload as ApiProUpRegTxPayload} />;
    case 4:
      return <ProUpRevTxBody p={payload as ApiProUpRevTxPayload} />;
    case 5:
      if ("merkleRootMNList" in payload)
        return <CoinbasePayload p={payload} blockHeight={blockHeight} />;
      break;
    case 6:
      return (
        <QcTxBody p={payload as ApiQcTxPayload} blockHeight={blockHeight} />
      );
  }
  return <PayloadRow label="Details">Unrecognized payload</PayloadRow>;
}

function Muted() {
  return <span className="text-muted-foreground">—</span>;
}

function PayloadValue({
  value,
  label,
  children,
}: {
  value: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex min-w-0 items-center justify-end gap-2">
      {children}
      <CopyButton value={value} label={label} />
    </span>
  );
}

function HexValue({ value }: { value: string | null | undefined }) {
  if (!value) return <Muted />;
  return (
    <PayloadValue value={value}>
      <Hint content={value}>
        <span className="font-mono truncate">{value}</span>
      </Hint>
    </PayloadValue>
  );
}

function HeightPill({ height }: { height: number | null | undefined }) {
  if (height == null) return <Muted />;
  return (
    <PayloadValue value={String(height)} label="Copy block height">
      <Link
        to="/blocks/$hashOrHeight"
        params={{ hashOrHeight: String(height) }}
        className="font-mono text-accent hover:underline"
      >
        #{formatNumber(height)}
      </Link>
    </PayloadValue>
  );
}

function TxHashLink({ hash }: { hash: string | null | undefined }) {
  if (!hash) return <Muted />;
  return (
    <PayloadValue value={hash} label="Copy transaction hash">
      <Hint content={hash}>
        <Link
          to="/transactions/$hash"
          params={{ hash }}
          className="font-mono min-w-0 truncate text-accent hover:underline"
        >
          {hash}
        </Link>
      </Hint>
    </PayloadValue>
  );
}

function PayoutRow({
  script,
  operator = false,
}: {
  script: string;
  operator?: boolean;
}) {
  const network = useStore(appStore, (state) => state.network);
  if (!script?.trim()) return null;
  const address = payoutAddress(script, network);
  const label = operator ? "Operator payout" : "Payout";
  return (
    <PayloadRow
      label="Payout"
      description={address ? `${label} address` : `${label} script`}
    >
      {address ? (
        <PayloadValue value={address} label="Copy payout address">
          <Hint
            content={
              <>
                {address}
                <br />
                {script}
              </>
            }
          >
            <Link
              to="/address/$address"
              params={{ address }}
              className="min-w-0 truncate font-mono text-accent hover:underline"
            >
              {address}
            </Link>
          </Hint>
        </PayloadValue>
      ) : (
        <HexValue value={script} />
      )}
    </PayloadRow>
  );
}

function ServiceValue({
  service,
}: {
  service: ApiProRegTxPayload | ApiProUpServTxPayload;
}) {
  const { ipAddress, port } = service;
  const endpoint =
    ipAddress && port
      ? `${ipAddress.includes(":") ? `[${ipAddress}]` : ipAddress}:${port}`
      : null;
  return endpoint ? (
    <Hint content={endpoint}>
      <span className="truncate font-mono">{endpoint}</span>
    </Hint>
  ) : (
    <Muted />
  );
}

function PercentValue({ basisPoints }: { basisPoints: number }) {
  const pct = basisPoints / 100;
  const text = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
  return text;
}

function ProRegTxBody({ p }: { p: ApiProRegTxPayload }) {
  const internalCollateral = /^0{64}$/.test(p.collateralOutpoint?.txId ?? "");
  return (
    <>
      <PayloadRow label="Type">{p.type}</PayloadRow>
      {internalCollateral ? (
        <PayloadRow label="Collateral" description="Collateral output">
          <Link
            from="/transactions/$hash"
            hash={`output-${p.collateralOutpoint.vOut}`}
            className="text-accent hover:underline"
          >
            Output #{p.collateralOutpoint.vOut}
          </Link>
        </PayloadRow>
      ) : (
        <>
          <PayloadRow label="Collateral" description="Collateral hash">
            <TxHashLink hash={p.collateralOutpoint?.txId} />
          </PayloadRow>
          <PayloadRow label="Index" description="Collateral index">
            {p.collateralOutpoint?.vOut ?? "—"}
          </PayloadRow>
        </>
      )}
      <PayloadRow label="Service">
        <ServiceValue service={p} />
      </PayloadRow>
      <PayloadRow label="Owner" description="Owner key ID">
        <HexValue value={/^0{40}$/.test(p.keyIdOwner) ? null : p.keyIdOwner} />
      </PayloadRow>
      <PayloadRow label="Voting" description="Voting key ID">
        <HexValue value={p.keyIdVoting} />
      </PayloadRow>
      <PayloadRow label="Operator" description="Operator public key">
        <HexValue value={p.pubKeyOperator} />
      </PayloadRow>
      <PayoutRow script={p.scriptPayout} />
      <PayloadRow label="Reward" description="Operator reward">
        <PercentValue basisPoints={p.operatorReward} />
      </PayloadRow>
    </>
  );
}

function ProUpServTxBody({ p }: { p: ApiProUpServTxPayload }) {
  return (
    <>
      <PayloadRow label="Type">{p.type}</PayloadRow>
      <PayloadRow label="Service">
        <ServiceValue service={p} />
      </PayloadRow>
      <PayoutRow script={p.scriptOperatorPayout} operator />
    </>
  );
}

function ProUpRegTxBody({ p }: { p: ApiProUpRegTxPayload }) {
  return (
    <>
      <PayloadRow label="Voting" description="Voting key ID">
        <HexValue value={p.keyIdVoting} />
      </PayloadRow>
      <PayloadRow label="Operator" description="Operator public key">
        <HexValue value={p.pubKeyOperator} />
      </PayloadRow>
      <PayoutRow script={p.scriptPayout} />
    </>
  );
}

function ProUpRevTxBody({ p }: { p: ApiProUpRevTxPayload }) {
  const reasonLabel = REVOCATION_REASONS[p.reason] ?? `Reason ${p.reason}`;
  return (
    <PayloadRow label="Reason">
      <span>
        {p.reason}{" "}
        <span className="text-muted-foreground">· {reasonLabel}</span>
      </span>
    </PayloadRow>
  );
}

function CoinbasePayload({
  p,
  blockHeight,
}: {
  p: ApiCbTxPayload;
  blockHeight?: number;
}) {
  const diff = transactionAmount(p.bestCLHeightDiff);
  const hasSignature = Boolean(
    p.bestCLSignature && !/^0+$/.test(p.bestCLSignature),
  );
  const signedHeight =
    hasSignature &&
    diff != null &&
    Number.isSafeInteger(p.height) &&
    p.height > diff
      ? p.height - diff - 1
      : null;
  return (
    <>
      {(
        [
          [
            "Masternodes",
            "Merkle root of the deterministic masternode list",
            p.merkleRootMNList,
          ],
          ["Quorums", "Merkle root of active quorums", p.merkleRootQuorums],
        ] as const
      ).map(
        ([label, description, value]) =>
          value != null && (
            <PayloadRow key={label} label={label} description={description}>
              <HexValue value={value} />
            </PayloadRow>
          ),
      )}
      {signedHeight != null && (
        <PayloadRow
          label={
            <InfoPopover label="ChainLock height" trigger="ChainLock">
              Block signed by the quorum. Height offset: {diff}.
            </InfoPopover>
          }
        >
          <HeightPill height={signedHeight} />
        </PayloadRow>
      )}
      {hasSignature && (
        <PayloadRow
          label={
            <InfoPopover label="ChainLock signature" trigger="Signature">
              BLS signature of the ChainLock quorum.
            </InfoPopover>
          }
        >
          <HexValue value={p.bestCLSignature} />
        </PayloadRow>
      )}
      {p.height !== blockHeight && (
        <PayloadRow label="Height">
          <HeightPill height={p.height} />
        </PayloadRow>
      )}
      {signedHeight == null && diff != null && (
        <PayloadRow label="Offset">{formatNumber(diff)}</PayloadRow>
      )}
    </>
  );
}

function QcTxBody({
  p,
  blockHeight,
}: {
  p: ApiQcTxPayload;
  blockHeight?: number;
}) {
  const c = p.commitment;
  return (
    <>
      {p.height !== blockHeight && (
        <PayloadRow label="Height" description="Payload height">
          <HeightPill height={p.height} />
        </PayloadRow>
      )}
      <PayloadRow label="Commitment" description="Commitment version">
        {c.version}
      </PayloadRow>
      <PayloadRow label="LLMQ" description="LLMQ type">
        {c.llmqType}
      </PayloadRow>
      <PayloadRow label="Quorum" description="Quorum hash">
        <HexValue value={c.quorumHash} />
      </PayloadRow>
      {c.quorumIndex != null ? (
        <PayloadRow label="Index" description="Quorum index">
          {c.quorumIndex}
        </PayloadRow>
      ) : null}
      <PayloadRow label="Signers">{countBitsSet(c.signers)}</PayloadRow>
      <PayloadRow label="Members" description="Valid members">
        {countBitsSet(c.validMembers)}
      </PayloadRow>
      <PayloadRow label="Key" description="Quorum public key">
        <HexValue value={c.quorumPublicKey} />
      </PayloadRow>
      <PayloadRow label="Vector" description="Verification vector hash">
        <HexValue value={c.quorumVvecHash} />
      </PayloadRow>
      <PayloadRow label="Signature" description="Quorum signature">
        <HexValue value={c.quorumSig} />
      </PayloadRow>
      <PayloadRow label="Multisig" description="Member signature">
        <HexValue value={c.sig} />
      </PayloadRow>
    </>
  );
}
