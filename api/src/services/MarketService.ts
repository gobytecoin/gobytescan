import {Cache} from '../cache';
import MarketDataUnavailableError from '../errors/MarketDataUnavailableError';
import {Currency, CurrentData, DataPoint, MarketCacheEntry, MarketChart} from '../types/market';
import {
  MARKET_CACHE_LIFE_TIME,
  MARKET_FAILURE_LIFE_TIME,
  MARKET_REQUEST_TIMEOUT,
  MARKET_STALE_LIFE_TIME,
  MARKET_TICKER_LIFE_TIME,
  NESTEX_API_URL,
  NESTEX_MAX_TRADE_PAGES,
} from '../constants';

export {Currency, DataPoint} from '../types/market';

// GoByte trades on NestEX only, against USDT. USDT is taken as USD, and BTC
// values are converted with NestEX's own BTC/USDT price.
const GBX_TICKER = 'GBX_USDT';
const BTC_TICKER = 'BTC_USDT';

const HOUR = 3600;
const CHART_HOURS = 24;

interface NestexTicker {
  ticker_id: string;
  last_price: string;
  target_volume: string;
}

export interface NestexTrade {
  trade_id: string;
  price: string;
  quantity: string;
  timestamp: string;
}

interface Tickers {
  price: number;
  volume: number;
  btcPrice: number | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const fetchNestex = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${NESTEX_API_URL}${path}`, {signal: AbortSignal.timeout(MARKET_REQUEST_TIMEOUT)});

  if (!res.ok) {
    throw new Error(`NestEX error: ${res.status}`);
  }

  return await res.json() as T;
};

const positive = (value: string | undefined): number | null => {
  const number = Number(value);
  return value != null && Number.isFinite(number) && number > 0 ? number : null;
};

export const parseTickers = (tickers: NestexTicker[]): Tickers => {
  const gbx = tickers.find(({ticker_id: id}) => id === GBX_TICKER);
  const btc = tickers.find(({ticker_id: id}) => id === BTC_TICKER);
  const price = positive(gbx?.last_price);

  if (price == null) {
    throw new Error(`NestEX returned no price for ${GBX_TICKER}`);
  }

  return {
    price,
    volume: positive(gbx?.target_volume) ?? 0,
    btcPrice: positive(btc?.last_price),
  };
};

/**
 * Hourly closing price and traded volume in USD for the 24 hours up to `now`
 * (unix seconds). Trades may come in any order and may repeat, because new ones
 * shift the pages while they are read. An hour without trades keeps the last
 * price; hours before the first known trade are left out.
 */
export const tradesToChart = (trades: NestexTrade[], now: number): MarketChart => {
  const lastHour = Math.floor(now / HOUR) * HOUR;
  const firstHour = lastHour - (CHART_HOURS - 1) * HOUR;

  const sorted = [...new Map(trades.map((trade) => [trade.trade_id, trade])).values()]
    .map(({price, quantity, timestamp}) => ({
      price: Number(price),
      quantity: Number(quantity),
      timestamp: Number(timestamp) / 1000,
    }))
    .filter(({price, quantity, timestamp}) => price > 0 && quantity >= 0 && Number.isFinite(timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);

  const prices: DataPoint[] = [];
  const volumes: DataPoint[] = [];
  let close: number | null = null;
  let next = 0;

  for (let hour = firstHour; hour <= lastHour; hour += HOUR) {
    let volume = 0;

    while (next < sorted.length && sorted[next].timestamp < hour + HOUR) {
      const {price, quantity, timestamp} = sorted[next++];
      close = price;

      if (timestamp >= hour) {
        volume += price * quantity;
      }
    }

    if (close != null) {
      prices.push({timestamp: hour, value: close});
      volumes.push({timestamp: hour, value: volume});
    }
  }

  return {prices, volumes};
};

const fetchTickers = async (): Promise<Tickers> => parseTickers(await fetchNestex<NestexTicker[]>('/cg/tickers'));

// The tradebook is paged newest first and has no time filter, so it is read
// until a page reaches back past the start of the chart.
const fetchChart = async (): Promise<MarketChart> => {
  const now = Date.now() / 1000;
  const start = (Math.floor(now / HOUR) - CHART_HOURS + 1) * HOUR;
  const trades: NestexTrade[] = [];

  for (let page = 1; page <= NESTEX_MAX_TRADE_PAGES; page++) {
    const {data} = await fetchNestex<{ data?: NestexTrade[] }>(`/cg/tradebook/GBX?page=${page}`);

    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    trades.push(...data);

    if (Number(data[data.length - 1].timestamp) / 1000 < start) {
      break;
    }
  }

  const chart = tradesToChart(trades, now);

  if (chart.prices.length === 0) {
    throw new Error(`NestEX returned no trades for ${GBX_TICKER}`);
  }

  return chart;
};

// ── Service ───────────────────────────────────────────────────────────────────

export default class MarketService {
  private cache: Cache;
  private getSupply: () => Promise<number>;
  private inFlight = new Map<string, Promise<unknown>>();

  /** @param getSupply current supply in GBX, for the market cap */
  constructor(cache: Cache, getSupply: () => Promise<number>) {
    this.cache = cache;
    this.getSupply = getSupply;
  }

  /**
   * Freshness is the entry's own age, not its Redis expiry, so a value that has
   * aged out is still there to answer with when the upstream cannot be reached.
   */
  private load = async <T>(key: string, ttlMs: number, fetchValue: () => Promise<T>): Promise<T> => {
    const cached = await this.cache.get<MarketCacheEntry<T>>(key);

    if (cached != null && Date.now() - cached.fetchedAt < ttlMs) {
      return cached.value;
    }

    // A recent failure short-circuits the retry, so a lasting outage costs one
    // attempt per marker rather than one per request.
    if (await this.cache.get(`${key}:down`) != null) {
      if (cached != null) {
        return cached.value;
      }

      throw new Error(`Upstream for ${key} is down`);
    }

    const running = this.inFlight.get(key) as Promise<T> | undefined;

    if (running != null) {
      return await running;
    }

    const refresh = fetchValue()
      .then(async (value) => {
        await this.cache.set(key, {value, fetchedAt: Date.now()}, MARKET_STALE_LIFE_TIME);
        return value;
      })
      .catch(async (e) => {
        console.error(e);

        await this.cache.set(`${key}:down`, true, MARKET_FAILURE_LIFE_TIME);

        if (cached != null) {
          return cached.value;
        }

        throw e;
      })
      .finally(() => this.inFlight.delete(key));

    this.inFlight.set(key, refresh);

    return await refresh;
  };

  private getTickers = async (): Promise<Tickers> => {
    try {
      return await this.load('market:nestex:tickers', MARKET_TICKER_LIFE_TIME, fetchTickers);
    } catch {
      throw new MarketDataUnavailableError('Market data is not available');
    }
  };

  /** What one USD is worth in `currency`. */
  private getRate = async (currency: Currency): Promise<number> => {
    if (currency === 'usd') {
      return 1;
    }

    const {btcPrice} = await this.getTickers();

    if (btcPrice == null) {
      throw new MarketDataUnavailableError('BTC price is not available');
    }

    return 1 / btcPrice;
  };

  // ── Current ──────────────────────────────────────────────────────────────

  private getCurrentData = async (currency: Currency): Promise<CurrentData> => {
    const [{price, volume}, rate] = await Promise.all([this.getTickers(), this.getRate(currency)]);

    return {price: price * rate, volume: volume * rate};
  };

  getCurrentPrice = async (currency: Currency): Promise<number> =>
    (await this.getCurrentData(currency)).price;

  getCurrentMarketCap = async (currency: Currency): Promise<number> => {
    const [price, supply] = await Promise.all([this.getCurrentPrice(currency), this.getSupply()]);

    return price * supply;
  };

  getCurrentVolume = async (currency: Currency): Promise<number> =>
    (await this.getCurrentData(currency)).volume;

  // ── Historical ────────────────────────────────────────────────────────────

  private getHistoricalChart = async (currency: Currency): Promise<MarketChart> => {
    const rate = await this.getRate(currency);
    let chart: MarketChart;

    try {
      chart = await this.load('market:nestex:chart', MARKET_CACHE_LIFE_TIME, fetchChart);
    } catch {
      throw new MarketDataUnavailableError('Historical chart is not available');
    }

    const convert = ({timestamp, value}: DataPoint): DataPoint => ({timestamp, value: value * rate});

    return {prices: chart.prices.map(convert), volumes: chart.volumes.map(convert)};
  };

  getHistoricalPrices = async (currency: Currency): Promise<DataPoint[]> =>
    (await this.getHistoricalChart(currency)).prices;

  // The supply grows by less than 0.02% a day, so today's stands in for the
  // whole chart.
  getHistoricalMarketCaps = async (currency: Currency): Promise<DataPoint[]> => {
    const [prices, supply] = await Promise.all([this.getHistoricalPrices(currency), this.getSupply()]);

    return prices.map(({timestamp, value}) => ({timestamp, value: value * supply}));
  };

  getHistoricalVolumes = async (currency: Currency): Promise<DataPoint[]> =>
    (await this.getHistoricalChart(currency)).volumes;
}
