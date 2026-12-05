# neon Calculator

Calculator, converters and handwritten Math Notes for Android 8 and newer.
*Innovation in every photon.*

## Get the APK

1. Create a new GitHub repository (private is fine).
2. Upload **everything inside this folder**, including the hidden `.github` folder.
   - Computer: *Add file → Upload files*, then drag the contents in. Show hidden files first
     (macOS: `Cmd+Shift+.`; Windows Explorer: View → Show → Hidden items).
   - If `.github` did not upload: *Add file → Create new file*, name it
     `.github/workflows/build-apk.yml`, and paste in that file's contents.
3. Open the **Actions** tab → *Build neon Calculator APK*. A push starts it; *Run workflow* also does.
4. When the run is green, download the artifact **neon-calculator-debug-apk**, unzip it and
   open `neon-calculator-debug.apk` on the phone. Allow "Install unknown apps" for the app you
   open it with. If Samsung's Auto Blocker refuses, turn it off for the install, then on again.

Every later push builds a new APK that installs over the old one and keeps your data.

If a run fails, open the red step and copy the error lines.

## What is inside

| Part | Where |
|---|---|
| Interface (HTML, CSS, JavaScript, bundled; no remote code) | `app/src/main/assets/www` |
| Android shell: palette, insets, haptics, clipboard, rates | `MainActivity.java` |
| Handwriting recognition | `InkEngine.java` |
| Tests (`node --test tests/*.test.js`) | `tests/` |
| Supplied artwork and icon script | `branding/` |

Capacitor is not used: the app needs only a few native calls, so a small WebView shell
keeps the build to a single library (ML Kit).

## Behaviour worth knowing

- `a + b%` means "a plus b percent of a" (200 + 10% = 220). `a × b%` multiplies by b/100.
- Terminating decimals and fractions are computed exactly; roots, logs and trigonometry use
  double precision and show about 14 significant digits.
- `ʸ√x`: type the order first (3, ʸ√x, 8 = 2).
- Delete: swipe left on the number, one character per swipe. Drag right to look back along a long
  expression. Hold the number to copy.
- Modes (Calculator, Scientific, Converter, Math Notes) are all in the top-right button.
- History: tap a result to use it, tap the expression to edit it again. Swipe a row left for
  Copy and Delete; swipe it again to delete.
- Gallons are listed as US and UK. Time has no months or years.

## Phones and tablets

One app that adapts. Upright, it keeps the phone layout at any width. Sideways, the keypad becomes
five columns, Scientific sits to its left, and History docks as a side panel (drag its edge or
heading left to close it).

## Appearance

Automatic, with no settings: light or dark follows the phone. On Android 12+ the wallpaper colours
tint the app. On Samsung this happens only with *Wallpaper and style → Color palette* on; that is
read from an undocumented One UI setting, so check it on your device. Otherwise the app is Neon teal.

Launcher icon: silver in light mode, black in dark mode, and the themed (system-tinted) version
when themed icons are on. Some launchers only refresh the light/dark choice after a restart.

## Math Notes: the recognition choice

| Option | For | Against |
|---|---|---|
| **ML Kit Digital Ink (used)** | Free, runs on the phone, no account | Reads text, has no maths model |
| MyScript iink | Built for maths | Needs a developer certificate tied to the app; licensing terms apply |
| Cloud services such as Mathpix | Strong on 2-D maths | Account and key, usually paid, needs a connection, uploads your writing |
| Own on-device model | Full control | Needs training data and a long training effort |

So ML Kit reads characters, and `inklayout.js` works out the structure: operators from their
shape, fraction bars, root signs, raised exponents and separate lines.

Limits:
- Arithmetic, brackets, percentages, factorials, simple fractions, roots, powers and π.
- No variables, equation solving, integrals, sums or matrices.
- Write fairly upright, leave space between separate calculations, make fraction bars clearly
  wider than the digits, and raise exponents well above the line.
- Check the "read as" line under each answer. A misread character gives a wrong answer.
- The first use downloads a model of about 20 MB. After that it works offline.
- Google's ML Kit SDK may send diagnostic and usage metrics (not covered by this app's code).

## Exchange rates

[Rates By Exchange Rate API](https://www.exchangerate-api.com), the open endpoint: no key,
updated daily. The app shows when rates were published and downloaded, marks them LIVE or
CACHED, and shows nothing if it has never downloaded any.

## Lettering

[Fredoka](https://github.com/google/fonts/tree/main/ofl/fredoka) Medium, bundled under the SIL Open Font License
(`app/src/main/assets/www/fonts/OFL-Fredoka.txt`). It has no π or √, so those two use the system font.

## Permissions

`INTERNET` is the only one this project declares. ML Kit's libraries add
`ACCESS_NETWORK_STATE` when the manifests are merged.

## Signing

`app/neon-debug.keystore` is a throwaway **debug** key committed so updates keep one signature.
Anyone with the repository can sign with it, so never use it for a store release.
