# Home street: WebGPU trial test sheet

Run the same steps on both branches, on the same phone, and compare the notes.

- **A**, `sto-1353-home-street` (PR 178): draws with `expo-gl`
- **B**, the WebGPU trial branch: draws with `react-native-webgpu`

## Build

Each branch has its own native module, so each needs its own new build. They share one app id, so the
second replaces the first: finish A, then build B.

```bash
pnpm install
pnpm --filter @wordpoker/mobile exec expo prebuild --clean
pnpm --filter @wordpoker/mobile exec expo run:ios --device --configuration Release
pnpm --filter @wordpoker/mobile exec expo run:android --device --variant release
```

`prebuild --clean` replaces `ios/` and `android/`. Judge speed only on release builds. Run the iPhone once
more from Xcode in Debug too: that is where warnings about the canvas's layer show.
A release build also uploads source maps to PostHog; if that step stops the Android build, skip it with
Gradle's `-x` and the `..._PostHogUpload_...` task it names.
Turn Reduce Motion off, or Home shows only the still.

## Steps

| # | Do this | Look for | A | B |
|---|---|---|---|---|
| 1 | Open Home cold, twice | Time until the lights move; any flash or jump as the street covers the still | | |
| 2 | Look at the sign's frame, awning and fence | Jagged or crawling edges | | |
| 3 | Turn Reduce Motion on, take a screenshot, turn it off, take another | Same colours in both: moon glow, light on the cobbles, green lamp, OPEN | | |
| 4 | Watch one 12-second loop | Smooth; the E dims twice at 7–8 s, then the sign brightens | | |
| 5 | Record frame times for 30 s on Home (Xcode GPU report; `adb shell dumpsys gfxinfo com.wordpoker.wordpoker`) | 30 fps; the 95th percentile | | |
| 6 | Leave Home open for 5 minutes | Heat, battery, memory climbing | | |
| 7 | Tap each tab and board once, right as the sign brightens | Every first tap answers | | |
| 8 | Open Friends, History and Solo, and go back each time | Street holds still behind them and carries on after | | |
| 9 | Send the app to the background for 10 s, then for 2 minutes | Street returns, never black | | |
| 10 | Lock and unlock on Home | Same | | |
| 11 | Open an offline table, turn the phone to landscape, go back Home still holding it sideways, then turn it upright; 5 times. On Android also resize Home in split screen | Home stays portrait; right framing, no stretch | | |
| 12 | Go to an offline table and back, 20 times. Note memory after trips 1, 5, 10, 15 and 20 | No crash, no still that stays, memory levels off | | |
| 13 | Repeat 1 and 12 on the oldest Android phone you have | Starts, or keeps the still; never crashes | | |

Note the phone, OS version and app download size for each branch.

On the emulator, table trips cost memory (about 6 MB each in a debug build) and some frame rate even with
Reduce Motion on, when no street runs. So for step 12 compare A with B, and with Reduce Motion on.

## Choosing

B is worth switching to if it matches A on 3, 9 and 12 and is better on 2 or 5. Any crash or black street in
9–13 that A doesn't have rules it out until it is fixed upstream.

- B raises the lowest Android version from 7.0 to 8.0 (API 26).
- Known upstream problems to watch for: [Android crash while configuring](https://github.com/wcandillon/react-native-webgpu/issues/407)
  and [iOS layer changed off the main thread](https://github.com/wcandillon/react-native-webgpu/issues/458).
