import type { Network } from "@/lib/store";

/** P2PKH and P2SH addresses: G and 5 on mainnet, n and 9 on testnet. */
export const addressPatterns: Record<Network, RegExp> = {
  mainnet: /^[G5][1-9A-HJ-NP-Za-km-z]{25,33}$/,
  testnet: /^[n9][1-9A-HJ-NP-Za-km-z]{25,33}$/,
};

export const anyAddressPattern = /^[G5n9][1-9A-HJ-NP-Za-km-z]{25,33}$/;
