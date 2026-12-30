interface BlockRow {
  height: number;
  hash: string;
  version: number;
  timestamp: Date;
  size: number;
  difficulty: number;
  merkle_root: string;
  previous_block_hash: string;
  nonce: bigint;
  tx_count: number;
  block_size: number;
  confirmations: number;
  superblock: boolean;
  fees: string | null;
}

interface BlockObject {
  height?: number;
  hash?: string;
  version?: number;
  timestamp?: Date;
  txCount?: number;
  size?: number;
  txs?: string[];
  difficulty?: number;
  merkleRoot?: string;
  previousBlockHash?: string;
  nonce?: bigint;
  confirmations?: number;
  superblock?: boolean;
  fees?: number;
}

export default class Block {
  height: number | null;
  hash: string | null;
  version: number | null;
  timestamp: Date | null;
  txCount: number | null;
  size: number | null;
  difficulty: number | null;
  merkleRoot: string | undefined;
  previousBlockHash: string | null;
  nonce: bigint;
  confirmations: number | null;
  superblock: boolean | null;
  fees: number | null;

  constructor(
    height?: number,
    hash?: string,
    version?: number,
    timestamp?: Date,
    txCount?: number,
    size?: number,
    difficulty?: number,
    merkleRoot?: string,
    previousBlockHash?: string,
    nonce?: bigint,
    confirmations?: number,
    superblock?: boolean,
    fees?: number,
  ) {
    this.height = height ?? null;
    this.hash = hash ?? null;
    this.version = version ?? null;
    this.timestamp = timestamp ?? null;
    this.txCount = txCount ?? null;
    this.size = size ?? null;
    this.difficulty = difficulty ?? null;
    this.merkleRoot = merkleRoot;
    this.previousBlockHash = previousBlockHash ?? null;
    this.nonce = nonce ?? null;
    this.confirmations = confirmations ?? null;
    this.superblock = superblock ?? null;
    this.fees = fees ?? null;
  }

  static fromRow({ height, hash, version, timestamp, tx_count, size, difficulty, merkle_root, previous_block_hash, nonce, confirmations, superblock, fees }: BlockRow): Block {
    return new Block(height, hash, version, timestamp, tx_count, size, difficulty, merkle_root, previous_block_hash, nonce, confirmations, superblock, fees != null ? Number(fees) : undefined);
  }

  static fromObject({ height, hash, version, timestamp, txCount, size, difficulty, merkleRoot, previousBlockHash, nonce, confirmations, superblock, fees }: BlockObject): Block {
    return new Block(height, hash, version, timestamp, txCount, size, difficulty, merkleRoot, previousBlockHash, nonce, confirmations, superblock, fees);
  }
}
