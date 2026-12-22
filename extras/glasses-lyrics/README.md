# Old Psalter lyrics on Even G2 and MemoMind

These are **source-only, experimental** companions, not store listings or signed downloads. Choose a book and search for a setting number or a first line on your phone. Open it to send a page of lyrics to the glasses. You can go forward, back a page, or return to the picker; the next line is previewed when space allows. Use **Edition and credits** on the phone for the source and territorial qualifications. There is no audio, notation, microphone, account sync or remote lyrics service. The main website and its Meta glasses route do not import these examples.

## Build locally

Use Node 24, npm, and Git. From the root of a clean public OldPsalter checkout:

```sh
npm ci
cd extras/glasses-lyrics
npm ci --ignore-scripts
npm run catalog
npm test
```

The root install creates the site's normal generated score modules. **The full website build and soundfont downloads are not required.** All lyric data and packages below stay in ignored local folders. Build **one** platform or both. Replace the example IDs with reverse-domain IDs that you own; supply your own name. Neither command signs in, registers your app, uploads a package or publishes anything.

### Even G2

```sh
npm run pack -- even your.domain.psalter "Your name"
```

This creates `output/even/` and `output/lyrics.ehpk` using Even Hub SDK 0.0.16 and CLI 0.3.1. For phone/laptop **on the same trusted LAN**, serve **only** the built `output/even` directory (e.g. `python -m http.server 5173 --bind YOUR_LAN_IP --directory output/even`). From here run `npx evenhub qr --url http://YOUR_LAN_IP:5173/`. Use the official [Developer Mode quickstart](https://hub.evenrealities.com/docs/get-started/quickstart) to enable Developer Mode using the same Even account as the phone. Open the app's developer/prototype preview and scan that QR. This is a development URL; it is not a permanently installed app. Stop the server when finished.

For an installable test, use [Even's Private/Beta process](https://hub.evenrealities.com/docs/test) with your own account, ID, and test users, following the [CLI guide](https://hub.evenrealities.com/docs/cli). Nothing in this repo uploads or promotes builds. The phone can navigate even without temple/ring input. The adapter maps click or scroll down to next, scroll up to previous, and double-click to the picker.

### MemoMind PhoneSDK

Use the [official toolkit](https://github.com/memomind-open/plugin-open-platform), subject to its [terms](https://open-platform.memo-mind.com/terms). Vendor sources, firmware and executables are not included here.

```sh
git clone https://github.com/memomind-open/plugin-open-platform.git vendor-memo
git -C vendor-memo checkout --detach 5e7e573d2e484177ae94b1ffe81646b73fbbb54b
npm run pack -- memo your.domain.psalter
```

Set `MEMOMIND_SDK_DIR` to reuse a checkout at that exact revision. The build uses PhoneSDK 0.1.0 to create `output/memo/` and `output/lyrics.mmpkg`. In [Desktop Studio](https://open-platform.memo-mind.com/docs/get-started/quickstart/install-tools/?lang=en), select the full toolkit root, import the new MMPKG and pair it with the toolkit's **GM Web Bridge** GMP. Keep the supplied bridge's ID in the template; only the *application* ID is yours. Use an official toolkit release containing the appropriate Studio binaries and bridge sidecars if the source checkout lacks them.

For a device, follow [QR installation and testing](https://open-platform.memo-mind.com/docs/get-started/quickstart/lan-install/?lang=en): use the same trusted LAN, sign into the phone app with the **developer account that owns the application**, pair the glasses over Bluetooth, and scan Studio's current installation QR from the developer workspace. The MMPKG alone is not an end-user installer. Display access is required; button events are optional. Single press advances, double goes back a page, long returns to the picker. Phone controls work without button permission.

## Corpus and tests

The catalog is generated from **this repository**, not downloaded from the production website. Eligibility is US-focused, component-specific, and intentionally narrower than website availability:

| Public book | Entries | With lyrics |
| --- | ---: | ---: |
| 1912 Psalter | 473 | 413 original numbered texts; variants and later supplements held |
| Psalter 2025 (partial public source) | 130 | 73 hash-checked admitted settings; all 57 rights notices withhold text |
| Traditional Hymns | 52 | 25; two other entries redirect to their moved settings |
| Traditional + Contemporary | 97 | 46 |

All 473 legacy positions remain in the picker. The 60 notice-only positions are 23 alternate settings within numbers 1–413 and the 37 later numbers 414–450. They are held pending separate exact-text review for this package, not declared copyrighted or removed from the site. All 57 withheld revised entries also remain selectable with a notice; no additional settings from another edition are fetched.

Hymns require one of the documented US public-domain source bases, keep credits, and use the repository's exact editorial projections. The local build refuses a changed text/rights snapshot rather than exporting it automatically. Review the exact edition and [licensing evidence](../../docs/licensing.md) before changing the generator or distributing anything in a particular territory. Blocked entries have numbers and a notice, not lyric excerpts.

Tests cover book-scoped search, page boundaries, intact verse text, omission notices, redirects, attribution, and package generation. The adapters have been exercised in Even's desktop simulator and MemoMind's Browser Studio. **No physical glasses, successful on-device installation, optical fit, or offline cold launch are claimed.** Both packaging paths are local, and no plugin binaries are hosted by this project.
