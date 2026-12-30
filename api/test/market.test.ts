import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseTickers, tradesToChart} from '../src/services/MarketService';

const ticker = (ticker_id: string, last_price: string, target_volume = '0') => ({ticker_id, last_price, target_volume});
const trade = (trade_id: string, seconds: number, price: string, quantity: string) =>
  ({trade_id, price, quantity, timestamp: String(seconds * 1000)});

const HOUR = 3600;
const NOW = 1000 * HOUR + 1800;

test('reads GBX and BTC from the NestEX tickers', () => {
  assert.deepEqual(
    parseTickers([ticker('BTC_USDT', '48747.84250'), ticker('GBX_USDT', '0.000334920', '5.447742')]),
    {price: 0.00033492, volume: 5.447742, btcPrice: 48747.8425},
  );
});

test('BTC may be missing, GBX may not', () => {
  assert.equal(parseTickers([ticker('GBX_USDT', '0.0003')]).btcPrice, null);
  assert.throws(() => parseTickers([ticker('BTC_USDT', '48747')]));
  assert.throws(() => parseTickers([ticker('GBX_USDT', '0')]));
});

test('builds 24 hourly closes, newest-first and repeated trades included', () => {
  const trades = [
    trade('5', 1000 * HOUR + 60, '0.0005', '10'),
    trade('4', 998 * HOUR + 120, '0.0004', '10'),
    trade('3', 998 * HOUR + 60, '0.0003', '10'),
    trade('4', 998 * HOUR + 120, '0.0004', '10'),
    trade('1', 900 * HOUR, '0.0001', '10'),
  ];
  const {prices, volumes} = tradesToChart(trades, NOW);

  assert.equal(prices.length, 24);
  assert.equal(prices[0].timestamp, 977 * HOUR);
  // Before the first trade of the window the older price still applies.
  assert.deepEqual(prices[0].value, 0.0001);
  assert.equal(volumes[0].value, 0);
  assert.deepEqual(prices.slice(-3).map(({value}) => value), [0.0004, 0.0004, 0.0005]);
  assert.ok(Math.abs(volumes[21].value - 0.007) < 1e-12);
  assert.equal(volumes[22].value, 0);
});

test('leaves out hours before the first known trade', () => {
  const {prices} = tradesToChart([trade('1', 999 * HOUR, '0.0001', '1')], NOW);

  assert.deepEqual(prices.map(({timestamp}) => timestamp), [999 * HOUR, 1000 * HOUR]);
  assert.deepEqual(tradesToChart([], NOW), {prices: [], volumes: []});
});
