import assert from 'node:assert/strict';
import {test} from 'node:test';
import {addressFromScript, masternodePayment} from '../src/gobyte';
import BlockReward from '../src/models/BlockReward';

test('encodes output scripts like GoByte Core', () => {
  // Block 1692000, P2PKH
  assert.equal(
    addressFromScript('76a9146668a1db6b862d3b1da85900aaab2078d9dffba288ac', 'mainnet'),
    'GTBQgfqDvYtySrA1fbXUZGWstzvvjBqeHR',
  );
  // Genesis, P2PK
  assert.equal(
    addressFromScript('41043e5a5fbfbb2caa5f4b7c8fd24d890d6c244de254d579b5ba629f64c1b48275f59e0e1c834a60f6ffb4aaa022aaa4866434ca729a12465f80618fb2070045cb16ac', 'mainnet'),
    'GgezBbQkoQJs5eCLBj9uDyzU1U5PWwVHPD',
  );
  assert.equal(addressFromScript('6a', 'mainnet'), null);
  assert.equal(addressFromScript('', 'mainnet'), null);
});

test('masternode payments match mainnet coinbases', () => {
  assert.equal(masternodePayment(125000, 1500000000, 'mainnet'), 900000000);
  assert.equal(masternodePayment(162592, 1350000748, 'mainnet'), 945000522);
  assert.equal(masternodePayment(1692000, 673015835, 'mainnet'), 471111083);
});

const reward = (height: number, subsidy: number, totalfee: number, outputs: number[], superblock = false) => {
  const total = outputs.reduce((sum, value) => sum + value, 0);
  const {miner, masternode, treasury} = BlockReward.fromRPC({height, subsidy, totalfee}, undefined, {total, superblock, outputs});
  return {miner, masternode, treasury};
};

test('splits the reward without the masternode payments RPC', () => {
  assert.deepEqual(reward(1692000, 673015835, 0, [201904752, 471111083]), {miner: 201904752, masternode: 471111083, treasury: 0});
  // Owner and operator paid separately
  assert.deepEqual(reward(1692000, 673015835, 0, [201904752, 400000000, 71111083]), {miner: 201904752, masternode: 471111083, treasury: 0});
  // Block 790000 had no masternode to pay
  assert.deepEqual(reward(790000, 1039843751, 0, [1039843751]), {miner: 1039843751, masternode: 0, treasury: 0});
  // Superblock paying 100 GBX to a proposal
  assert.deepEqual(reward(1693440, 673015835, 0, [201904752, 471111083, 10000000000], true), {miner: 201904752, masternode: 471111083, treasury: 10000000000});
});
