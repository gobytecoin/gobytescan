//! GoByte-specific consensus and network helpers.
//!
//! GoByte blocks are hashed with NeoScrypt rather than X11/double-SHA256, and
//! its network magic, protocol version, and address prefixes are not part of
//! the Dash constants shipped by the `dashcore` crate.

use dashcore::hashes::{Hash, hash160, sha256d};
use dashcore::blockdata::script::Script;
use dashcore::consensus::encode;
use dashcore::{BlockHash, Network};

/// GoByte Core protocol version (0.16.2.x).
pub const PROTOCOL_VERSION: u32 = 70211;

unsafe extern "C" {
    fn neoscrypt(password: *const u8, output: *mut u8, profile: u32) -> i32;
}

/// Compute GoByte's NeoScrypt block hash from a block header.
pub fn block_hash(header: &dashcore::block::Header) -> BlockHash {
    let serialized = encode::serialize(header);
    debug_assert_eq!(serialized.len(), 80);
    let mut out = [0u8; 32];
    // Profile 0x0 is GoByte's consensus profile and cannot fail.
    let ret = unsafe { neoscrypt(serialized.as_ptr(), out.as_mut_ptr(), 0) };
    assert_eq!(ret, 0, "neoscrypt profile 0 failed");
    BlockHash::from_byte_array(out)
}

/// Append the hashes of consecutive headers, as `getheaders` returns them.
///
/// Each header names its parent's hash, so only the last one is hashed. That
/// matters: NeoScrypt takes about 0.3 ms, minutes for the whole chain.
pub fn push_header_hashes(headers: &[dashcore::block::Header], hashes: &mut Vec<BlockHash>) {
    hashes.extend(headers.iter().skip(1).map(|header| header.prev_blockhash));
    hashes.extend(headers.last().map(block_hash));
}

/// GoByte P2P message start magic as the little-endian u32 expected by
/// `dashcore::network::message::RawNetworkMessage`.
pub fn message_magic(network: Network) -> u32 {
    match network {
        Network::Mainnet => u32::from_le_bytes([0x1a, 0xb2, 0xc3, 0xd4]),
        Network::Testnet => u32::from_le_bytes([0xd1, 0x2b, 0xb3, 0x7a]),
        // As in 0.16.2.x. Core's develop branch uses the testnet value.
        Network::Devnet => u32::from_le_bytes([0x2e, 0xca, 0xff, 0xce]),
        Network::Regtest => u32::from_le_bytes([0xa1, 0xb3, 0xd5, 0x7b]),
    }
}

/// GoByte base58 version byte for P2PKH addresses.
pub fn pubkey_address_prefix(network: Network) -> u8 {
    match network {
        Network::Mainnet => 38,
        Network::Testnet | Network::Devnet | Network::Regtest => 112,
    }
}

/// GoByte base58 version byte for P2SH addresses.
pub fn script_address_prefix(network: Network) -> u8 {
    match network {
        Network::Mainnet => 10,
        Network::Testnet | Network::Devnet | Network::Regtest => 20,
    }
}

fn base58check_encode(payload: &[u8]) -> String {
    const ALPHABET: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

    let checksum = sha256d::Hash::hash(payload);
    let mut data = Vec::with_capacity(payload.len() + 4);
    data.extend_from_slice(payload);
    data.extend_from_slice(&checksum.to_byte_array()[..4]);

    let leading_zeros = data.iter().take_while(|&&b| b == 0).count();
    let mut digits: Vec<u8> = Vec::new();
    for &byte in &data {
        let mut carry = byte as u32;
        for digit in digits.iter_mut() {
            carry += (*digit as u32) << 8;
            *digit = (carry % 58) as u8;
            carry /= 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }

    let mut out = String::with_capacity(leading_zeros + digits.len());
    for _ in 0..leading_zeros {
        out.push('1');
    }
    for &digit in digits.iter().rev() {
        out.push(ALPHABET[digit as usize] as char);
    }
    out
}

fn encode_address(prefix: u8, hash: &[u8]) -> String {
    let mut payload = Vec::with_capacity(21);
    payload.push(prefix);
    payload.extend_from_slice(hash);
    base58check_encode(&payload)
}

/// Encode a public key hash as a GoByte address.
pub fn address_from_pubkey_hash(hash: &[u8; 20], network: Network) -> String {
    encode_address(pubkey_address_prefix(network), hash)
}

/// The public key of a P2PK script (`<33 or 65 byte key> OP_CHECKSIG`).
pub fn p2pk_public_key(script: &Script) -> Option<&[u8]> {
    const OP_CHECKSIG: u8 = 0xac;
    match script.as_bytes() {
        [33, key @ .., OP_CHECKSIG] if key.len() == 33 && matches!(key[0], 2 | 3) => Some(key),
        [65, key @ .., OP_CHECKSIG] if key.len() == 65 && key[0] == 4 => Some(key),
        _ => None,
    }
}

/// Encode a P2PKH, P2SH or P2PK output script as a GoByte address.
///
/// P2PK is credited to the address of its key, as GoByte Core does: the
/// 850,000 GBX coinbase of block 1 is such an output.
pub fn address_from_script(script: &Script, network: Network) -> Option<String> {
    let bytes = script.as_bytes();
    if script.is_p2pkh() && bytes.len() == 25 {
        Some(encode_address(pubkey_address_prefix(network), &bytes[3..23]))
    } else if script.is_p2sh() && bytes.len() == 23 {
        Some(encode_address(script_address_prefix(network), &bytes[2..22]))
    } else {
        let hash = hash160::Hash::hash(p2pk_public_key(script)?).to_byte_array();
        Some(address_from_pubkey_hash(&hash, network))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use dashcore::hashes::Hash;
    use dashcore::blockdata::block::{Header, Version};
    use dashcore::blockdata::script::ScriptBuf;
    use dashcore::CompactTarget;

    #[test]
    fn mainnet_genesis_hash() {
        let header = Header {
            version: Version::from_consensus(1),
            prev_blockhash: BlockHash::from_byte_array([0u8; 32]),
            merkle_root: "dc9a719dc1bcda39107ea55424f00cab512170a1cb69efa08531f483f2399f21"
                .parse()
                .unwrap(),
            time: 1510848000,
            bits: CompactTarget::from_consensus(0x1e0ffff0),
            nonce: 1631855,
        };
        assert_eq!(
            block_hash(&header).to_string(),
            "0000033b01055cf8df90b01a14734cae92f7039b9b0e48887b4e33a469d7bc07"
        );
    }

    #[test]
    fn header_hashes_follow_the_parent_links() {
        let mut headers: Vec<Header> = Vec::new();
        for nonce in 0..3 {
            headers.push(Header {
                version: Version::from_consensus(1),
                prev_blockhash: headers.last().map_or(BlockHash::from_byte_array([0u8; 32]), block_hash),
                merkle_root: "dc9a719dc1bcda39107ea55424f00cab512170a1cb69efa08531f483f2399f21".parse().unwrap(),
                time: 1510848000,
                bits: CompactTarget::from_consensus(0x1e0ffff0),
                nonce,
            });
        }
        let mut hashes = Vec::new();
        push_header_hashes(&headers, &mut hashes);
        assert_eq!(hashes, headers.iter().map(block_hash).collect::<Vec<_>>());

        push_header_hashes(&[], &mut hashes);
        assert_eq!(hashes.len(), 3);
    }

    #[test]
    fn genesis_p2pk_address() {
        let script_hex = "41043e5a5fbfbb2caa5f4b7c8fd24d890d6c244de254d579b5ba629f64c1b48275f59e0e1c834a60f6ffb4aaa022aaa4866434ca729a12465f80618fb2070045cb16ac";
        let script = ScriptBuf::from_hex(script_hex).unwrap();
        assert_eq!(
            address_from_script(script.as_script(), Network::Mainnet).as_deref(),
            Some("GgezBbQkoQJs5eCLBj9uDyzU1U5PWwVHPD")
        );
    }

    // Outputs of block 1692000, addresses as reported by GoByte Core.
    #[test]
    fn mainnet_p2pkh_addresses() {
        for (script, address) in [
            ("76a9146668a1db6b862d3b1da85900aaab2078d9dffba288ac", "GTBQgfqDvYtySrA1fbXUZGWstzvvjBqeHR"),
            ("76a914a4ce2014be5d18a3106814bff0eea6b8c987da1088ac", "GYsLARdHz4jLZz8JC1wQgz7rBJ63QpbJGj"),
        ] {
            let script = ScriptBuf::from_hex(script).unwrap();
            assert_eq!(address_from_script(script.as_script(), Network::Mainnet).as_deref(), Some(address));
        }
    }

    #[test]
    fn scripts_without_an_address() {
        for script in ["6a", "", "ac", "21ac", "5121ac"] {
            let script = ScriptBuf::from_hex(script).unwrap();
            assert!(address_from_script(script.as_script(), Network::Mainnet).is_none());
        }
    }

    #[test]
    fn mainnet_p2pkh_prefix() {
        // 20 bytes of zero hash produces a 34-char address starting with G.
        let mut bytes = vec![0x76, 0xa9, 0x14];
        bytes.extend_from_slice(&[0u8; 20]);
        bytes.extend_from_slice(&[0x88, 0xac]);
        let script = ScriptBuf::from_bytes(bytes);
        let addr = address_from_script(script.as_script(), Network::Mainnet).unwrap();
        assert!(addr.starts_with('G'));
    }
}
