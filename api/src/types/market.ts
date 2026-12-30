export type Currency = 'usd' | 'btc';

export interface DataPoint {
  timestamp: number;
  value: number;
}

export interface CurrentData {
  price: number;
  volume: number;
}

export interface MarketChart {
  prices: DataPoint[];
  volumes: DataPoint[];
}

export interface MarketCacheEntry<T> {
  value: T;
  fetchedAt: number;
}
