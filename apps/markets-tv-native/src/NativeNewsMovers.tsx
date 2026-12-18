import { useCallback, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { NEWS_MOVER_KEYS, emptyNewsMoverText, moverValue, newsMoverText, newsMoversPath, parseNewsMovers } from '../../../src/lib/markets-tv/newsMovers';
import type { TvReceiverNewsChannel } from '../../../src/lib/markets-tv/newsReceiver';
import { tvCompanyLogoFile, tvListingMark } from '../../../src/lib/markets-tv/assetMarks';
import { ORIGIN } from './api';
import { usePresentation } from './presentation';
import { request } from './receiverApi';
import { useResource } from './useResource';

function CompanyLogo({ symbol, exchange }: { symbol: string; exchange: string | null }) {
  const [failed, setFailed] = useState(false);
  const file = tvCompanyLogoFile(symbol, exchange);
  const listing = file ? null : tvListingMark(symbol, exchange);
  const local = file ?? listing?.file;
  const uri = local?.endsWith('.png') ? ORIGIN + '/markets-tv/assets/' + local
    : listing?.urls.find(url => /\.(png|jpe?g)$/i.test(url));
  const { colors } = usePresentation();
  if (!uri || failed) return <Text accessible={false} numberOfLines={1} style={[s.monogram, { color: colors.muted }]}>{symbol.slice(0, 1)}</Text>;
  return <Image source={{ uri }} alt="" accessible={false} resizeMode="contain" style={s.logo} onError={() => setFailed(true)}/>;
}

export function NativeNewsMovers({ channel, tickerPath, revision }: { channel: TvReceiverNewsChannel; tickerPath: string | null; revision: number }) {
  const { language, colors, row, align } = usePresentation();
  const path = newsMoversPath(channel, tickerPath);
  const load = useCallback(async (signal: AbortSignal) => parseNewsMovers(await request(path, signal), channel), [path, channel]);
  const result = useResource(path + ':' + revision, load, 180_000);
  const data = result.data?.channel === channel ? result.data : null;
  const iconSide = language === 'ar' ? { right: 8 } : { left: 8 };
  return <View style={s.container}>
    <View style={[s.grid, row]}>{NEWS_MOVER_KEYS.map(key => {
      const accent = key === 'gainers' ? colors.up : key === 'losers' ? colors.down : colors.border;
      const items = data?.lists[key];
      return <View key={key} style={[s.card, { backgroundColor: colors.panel, borderColor: colors.border }]}>
        <View style={[s.header, { backgroundColor: colors.bg }]}>
          <View accessible={false} style={[s.headerIcon, iconSide]}>
            {key === 'gainers' || key === 'losers'
            ? <Text accessible={false} style={[s.arrow, { color: accent }]}>{key === 'gainers' ? '↗' : '↘'}</Text>
            : <View accessible={false} style={[s.bars, key === 'leastTraded' && s.descending]}>
                {[6, 10, 14].map(height => <View key={height} style={[s.bar, { height, backgroundColor: accent }]} />)}
              </View>}
          </View>
          <Text numberOfLines={2} style={[s.title, { color: colors.text }]}>{newsMoverText(language, key)}</Text>
        </View>
        {items?.length ? items.map((item, index) => <View key={[item.symbol, item.exchange, item.currency].join(':')}
          style={[s.line, row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.bg }]}>
          <View style={[s.logoWell, { backgroundColor: colors.bg }]}><CompanyLogo symbol={item.symbol} exchange={item.exchange ?? null} /></View>
          <View style={s.identity}>
            <View style={[s.quote, row]}>
              <Text numberOfLines={1} style={[s.name, align, { color: colors.text }]}>{item.name}</Text>
              <Text numberOfLines={1} style={[s.price, { color: colors.text }]}>{priceFormat.format(item.price)} {item.currency}</Text>
            </View>
            <View style={[s.details, row]}>
              <Text numberOfLines={1} style={[s.symbol, s.small, align, { color: colors.muted }]}>{item.symbol}</Text>
              <Text numberOfLines={1} style={[s.value, { color: key === 'gainers' || key === 'losers' ? accent : colors.text }]}>{moverValue(item, key)}</Text>
            </View>
          </View>
        </View>) : <Text style={[s.empty, s.small, { color: colors.muted }]}>{emptyNewsMoverText(language, key, data, result.loading, Boolean(result.error))}</Text>}
      </View>;
    })}</View>
    <Text numberOfLines={2} style={[s.small, align, { color: colors.muted }]}>{newsMoverText(language,'partial')} · {newsMoverText(language,channel==='cryptoNews'?'cryptoVolume':'stocksVolume')}{data?.source ? ' · '+data.source : ''}</Text>
  </View>;
}

const priceFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const s = StyleSheet.create({
  container: { gap: 4 },
  grid: { gap: 8 },
  card: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  header: { justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 5 },
  headerIcon: { position: 'absolute', width: 18, alignItems: 'center' },
  title: { textAlign: 'center', fontSize: 19, fontWeight: '700' },
  arrow: { width: 18, fontSize: 19, textAlign: 'center' },
  bars: { width: 18, height: 16, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  descending: { flexDirection: 'row-reverse' },
  bar: { width: 3, borderRadius: 1 },
  line: { alignItems: 'center', gap: 7, marginHorizontal: 8, paddingVertical: 2 },
  logoWell: { width: 29, height: 29, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 24, height: 24 },
  monogram: { fontSize: 15, fontWeight: '700' },
  identity: { flex: 1, minWidth: 0 },
  quote: { alignItems: 'baseline', gap: 6 },
  name: { flexShrink: 1, minWidth: 0, fontSize: 16, fontWeight: '600' },
  price: { flexShrink: 0, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  details: { alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  symbol: { flexShrink: 1 },
  value: { flexShrink: 0, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  small: { fontSize: 13 },
  empty: { flex: 1, padding: 10, textAlign: 'center', textAlignVertical: 'center' },
});
