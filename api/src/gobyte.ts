import {createHash} from 'crypto';
import {utils as sdkUtils} from 'dash-core-sdk';
import {NETWORK} from './constants';

// GoByte base58 address version bytes (chainparams.cpp).
// Mainnet P2PKH 38 ('G'), P2SH 10 ('5').
// Testnet/devnet/regtest P2PKH 112 ('n'), P2SH 20 ('9').
export const GOBYTE_MAINNET_PUBKEY_PREFIX = 38;
export const GOBYTE_MAINNET_SCRIPT_PREFIX = 10;
export const GOBYTE_TESTNET_PUBKEY_PREFIX = 112;
export const GOBYTE_TESTNET_SCRIPT_PREFIX = 20;

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function sha256d(data: Uint8Array): Buffer {
  const first = createHash('sha256').update(data).digest();
  return createHash('sha256').update(first).digest();
}

export function base58checkEncode(payload: Uint8Array): string {
  const checksum = sha256d(payload).subarray(0, 4);
  const data = Buffer.concat([Buffer.from(payload), checksum]);

  let leadingZeros = 0;
  while (leadingZeros < data.length && data[leadingZeros] === 0) {
    leadingZeros++;
  }

  let value = BigInt(`0x${data.toString('hex') || '00'}`);
  let encoded = '';
  while (value > 0n) {
    encoded = BASE58_ALPHABET[Number(value % 58n)] + encoded;
    value /= 58n;
  }

  return '1'.repeat(leadingZeros) + encoded;
}

export function p2pkhAddress(hash160: Uint8Array, network: string = NETWORK): string {
  const prefix = network === 'mainnet'
    ? GOBYTE_MAINNET_PUBKEY_PREFIX
    : GOBYTE_TESTNET_PUBKEY_PREFIX;
  const payload = new Uint8Array(21);
  payload[0] = prefix;
  payload.set(hash160, 1);
  return base58checkEncode(payload);
}

export function p2shAddress(hash160: Uint8Array, network: string = NETWORK): string {
  const prefix = network === 'mainnet'
    ? GOBYTE_MAINNET_SCRIPT_PREFIX
    : GOBYTE_TESTNET_SCRIPT_PREFIX;
  const payload = new Uint8Array(21);
  payload[0] = prefix;
  payload.set(hash160, 1);
  return base58checkEncode(payload);
}

export function pubkeyToAddress(publicKey: Uint8Array, network: string = NETWORK): string {
  return p2pkhAddress(sdkUtils.SHA256RIPEMD160(publicKey), network);
}

/**
 * Parse a P2PKH, P2SH or P2PK output script and return its GoByte address.
 * P2PK counts as the address of its key, as in GoByte Core and the indexer.
 * Returns null for non-address scripts (multisig, OP_RETURN, nonstandard).
 */
export function addressFromScript(scriptHex: string, network: string = NETWORK): string | null {
  const bytes = Buffer.from(scriptHex, 'hex');

  // OP_DUP OP_HASH160 <20> OP_EQUALVERIFY OP_CHECKSIG
  if (
    bytes.length === 25 &&
    bytes[0] === 0x76 &&
    bytes[1] === 0xa9 &&
    bytes[2] === 0x14 &&
    bytes[23] === 0x88 &&
    bytes[24] === 0xac
  ) {
    return p2pkhAddress(bytes.subarray(3, 23), network);
  }

  // OP_HASH160 <20> OP_EQUAL
  if (
    bytes.length === 23 &&
    bytes[0] === 0xa9 &&
    bytes[1] === 0x14 &&
    bytes[22] === 0x87
  ) {
    return p2shAddress(bytes.subarray(2, 22), network);
  }

  // <33 or 65 byte key> OP_CHECKSIG
  if (
    bytes[bytes.length - 1] === 0xac &&
    ((bytes.length === 35 && bytes[0] === 33 && (bytes[1] === 2 || bytes[1] === 3)) ||
      (bytes.length === 67 && bytes[0] === 65 && bytes[1] === 4))
  ) {
    return pubkeyToAddress(bytes.subarray(1, -1), network);
  }

  return null;
}

// nMasternodePaymentsIncreaseBlock and nMasternodePaymentsIncreasePeriod
const MASTERNODE_PAYMENTS_INCREASE = {
  mainnet: { block: 124000, period: 17280 },
  testnet: { block: 4030, period: 10 },
};

/**
 * GetMasternodePayment() of GoByte Core: 50% of the block reward including
 * fees, then 60% and 70%. Integer satoshis, rounded down like in Core.
 */
export function masternodePayment(height: number, reward: number, network: string = NETWORK): number {
  const { block, period } = MASTERNODE_PAYMENTS_INCREASE[network];
  let payment = Math.floor(reward / 2);

  if (height > block) payment += Math.floor(reward / 10);
  if (height > block + period) payment += Math.floor(reward / 10);

  return payment;
}
