import { tvCountryGroup, type TvAsset } from './catalog';
import { tvSceneAssets } from './sceneCatalog';
import type { TvGroup } from '@/lib/markets-tv/types';

const sampleSize = 12;
const listingKey = (venue: string, symbol: string) => venue + ':' + symbol.toUpperCase();

export function sampleNewsDirectory(assets: readonly TvAsset[], group: TvGroup): TvAsset[] {
  // The six world-screen companies already have exchange-qualified feeds.
  // Use the remaining places for the wider directory without repeating a listing.
  const sample = group === 'world' ? [...tvSceneAssets('world').rows] : [];
  const seen = new Set<string>();
  for (const asset of sample) {
    const venue = asset.mic || asset.region || asset.exchange || '';
    seen.add(listingKey(venue, asset.symbol));
    if (asset.providerSymbol) seen.add(listingKey(venue, asset.providerSymbol));
  }
  const slots = sampleSize - sample.length;
  const buckets = new Map<string, TvAsset[]>();
  for (const asset of assets) {
    if (asset.assetType !== 'stock') continue;
    const venue = asset.mic || asset.region || asset.exchange || '';
    const key = listingKey(venue, asset.providerSymbol || asset.symbol);
    if (seen.has(key) || seen.has(listingKey(venue, asset.symbol))) continue;
    const groupKey = group === 'world' ? tvCountryGroup(asset.country ?? null) : venue;
    const bucket = buckets.get(groupKey) ?? [];
    if (bucket.length >= slots) continue;
    seen.add(key);
    bucket.push(asset);
    buckets.set(groupKey, bucket);
  }
  for (let index = 0; index < slots && sample.length < sampleSize; index++) {
    for (const bucket of buckets.values()) {
      if (bucket[index]) sample.push(bucket[index]);
      if (sample.length === sampleSize) break;
    }
  }
  return sample;
}
