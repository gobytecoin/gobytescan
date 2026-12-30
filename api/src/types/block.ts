export interface Coinbase {
  total: number;
  superblock: boolean;
  /** Output amounts in satoshis. */
  outputs: number[];
}
