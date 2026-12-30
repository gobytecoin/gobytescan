import type { Network } from "@/lib/store";
import mainnet from "./examples/mainnet.json";

type Sample = {
  target: string;
  body?: Record<string, unknown>;
  response: unknown;
  excerpt?: boolean;
  illustrative?: boolean;
  event?: string;
};
// Recorded on mainnet; testnet has no examples of its own.
const samples: Record<string, Sample> = mainnet;

export function exampleFor(
  network: Network,
  path: string,
): Sample & { network: Network } {
  if (path === "/transaction/broadcast") {
    return {
      network,
      illustrative: true,
      target: path,
      body: { hex: "<signed transaction hex>" },
      response: { txid: "<transaction ID>" },
    };
  }
  if (path === "/governance/proposal/:hash/vote") {
    return {
      network,
      illustrative: true,
      target: `${samples["/governance/proposal/:hash"].target}/vote`,
      body: {
        collateralTxId: "<collateral transaction ID>",
        collateralIndex: 0,
        outcome: "yes",
        time: 1767225600,
        signature: "<base64 signature>",
      },
      response: { result: "Voted successfully" },
    };
  }
  if (path === "/events/isdLock/:hash") {
    const txid = samples["/transaction/:hash"].target.slice(
      "/transaction/".length,
    );
    return {
      network,
      illustrative: true,
      target: path.replace(":hash", txid),
      event: "islock",
      response: { txid, instantLock: "<raw ISLOCK hex>" },
    };
  }
  const sample = samples[path];
  if (!sample) throw new Error(`Missing API example: ${path}`);
  return { ...sample, network: "mainnet" };
}
