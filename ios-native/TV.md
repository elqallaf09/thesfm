# THE SFM TV for Apple TV

`TheSFMtv` is the native Apple TV target in `TheSFM.xcodeproj`, with bundle identifier `com.thesfm.tv` and scheme `TheSFMtv`.

- **Screens:** four-column menu, trading hall, six markets, 29 news channels, market hours and settings (language and appearance).
- **Data:** the public `/api/tv/snapshot`, `/api/tv/news` and website news feeds. No account data and no keys. A failed refresh keeps the last answer on screen.
- **News:** a story opens with a QR code, because Apple TV has no browser.
- **Market hours:** copied from `src/lib/markets-tv/sessions.ts` and `sessionTimeline.ts`. Update `TVSession.all` when those change.
- **Not included yet:** account pairing, watchlist and investments.

`bash ios-native/scripts/capture-screens.sh TheSFMtv /tmp/screens` builds the app for the simulator and saves a picture of each screen. The `Mobile native validation` workflow does the same for all four apps.
