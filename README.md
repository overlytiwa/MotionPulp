# MotionPulp native source — development checkpoint

Expo SDK 58 / React Native 0.88 source for iOS and Android. This source checkpoint includes the in-progress layered exporter and Expo development client. The approved Press mark is in `assets/brand/Press.svg` and the app icon is in `assets/images/icon.png`.

## Build and run

Use Node 22 or newer. The app includes `expo-dev-client` and custom native modules (`MotionPulpExport` and `llama.rn`), so Expo Go cannot run it. No backend keys or paid services are required for local features.

### Android (Windows, macOS or Linux)

Install Android Studio and Android SDK, including required SDK licenses. Enable USB debugging on your Android device and connect it by USB.

```sh
npm ci
npx expo run:android --device
```

The first command installs dependencies. The second generates, builds and installs the Android development client. Disconnect USB after installation if desired. On subsequent runs:

```sh
npx expo start --dev-client --lan
```

Connect your computer and device to the same Wi-Fi and scan Metro's QR code using the installed development build or the phone's camera. Allow Node.js through Windows Firewall on private networks if prompted. If LAN discovery fails, enter the address displayed by Metro in the development client. Recompile after changes to native code or native dependencies.

### iPhone

On macOS with Xcode, connect the iPhone, enable Developer Mode, select your signing team and choose a unique iOS bundle identifier if prompted. Run `npm ci`, then `npx expo run:ios --device`. On Windows, a signed iOS development build created through Expo EAS requires an active Apple Developer Program membership. Once the signed client is installed, the same `npx expo start --dev-client --lan` command serves JavaScript over your local network. No iOS build is included.

See [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/) and [local builds](https://docs.expo.dev/guides/local-app-development/).

The onboarding uses the three photographs included in the approved MotionPulp design kit. [Portrait](https://images.unsplash.com/photo-1529139574466-a303027c1d8b), [surf](https://images.unsplash.com/photo-1502680390469-be75c86b636f) and [lake](https://images.unsplash.com/photo-1470770841072-f978cf4d019e).

## Completed in source

| Area | Implementation |
| --- | --- |
| Projects and media | SQLite persistence, native photo/video picker, copied app-local sources, empty projects and separate media library. Imported files are not automatically inserted. |
| Timeline | Dynamic lanes for overlapping text, overlays and audio; drag/reorder, trim handles, split, scrub, pinch zoom, snap, track move/hide, selection and undo/redo. Core tests cover overlapping lanes and track order. |
| Preview | Native `expo-video` players for video layers, `expo-audio` players for separate audio layers, image and text layers, basic opacity/rotation/scale keyframe interpolation, background color/image. Playback synchronization needs device testing. |
| Editor commands | Validated single-command operations for split, trim, delete, duplicate, move, volume, speed, opacity, mirror, rotate, crop, replace, overlay, audio extraction, freeze/reverse/noise flags, mask, clip/project adjustment values, aspect ratio, background, text style, keyframe, beat marker and layer order. The editor exposes a subset of these in contextual toolbars and panels. State changes do not imply export support. |
| Audio | Native system audio document picker, app-local copy, recorded voice files via `expo-audio`, separate audio timeline items and preview playback. Recording asks for microphone permission. |
| Text | 110 Google Fonts families whose font file and `OFL.txt` were verified in the Google Fonts repository at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`. Catalog entries link each exact license and font. Selected fonts download to app storage and load through `expo-font`. Custom `.ttf`/`.otf` import uses the OS document picker. Text export source now exists, but still needs runtime verification. |
| Local model manager | Three pinned GGUF + vision projector pairs: SmolVLM2 256M/500M and Qwen3-VL 2B Instruct. Exact revision, size and SHA-256 are in `src/core/modelCatalog.ts`. Download, progress, pause/resume/cancel, Wi-Fi-only preference, disk/RAM checks, verify, select and delete are in `src/core/modelFiles.ts`. The suggested RAM levels are approximate. |
| On-device AI | `llama.rn` multimodal runtime, bounded native JPEG frame samples from local videos, image inputs, JSON-schema output, strict one-tool parsing and an undoable project update. A multi-action response or rejection token is refused. No Auto Cut, cloud provider, Higgsfield adapter or external generation is implemented. |
| Native export | AVFoundation and Android Media3 source with a continuous main-video sequence and layered composition path for image, text, audio and video overlay layers. `makeLayeredExportPlan` validates ranges and rejects unsupported effects. Android module compilation passed; end-to-end output is unverified. The export action opens the OS share sheet after native completion. |

## Not completed or not verified

- Android export module compilation passed against Media3 1.9.1. Native iOS compilation and rendering remain unverified. Mixed orientation and codecs, color spaces, audio synchronization and share behavior need testing.
- Layered exporter implementation is in progress. Image, text, video overlay and separate audio composition code exists, but real output is unverified. Unsupported adjustments, masks, crop, keyframes, freeze, reverse and noise reduction may be rejected by export validation. Preview is not proof of render parity.
- Advanced warp, HSL/curves/color wheel, automatic beat detection, waveform editing, text stroke/drag handles, background blur, custom export presets and full adjustment controls are not implemented end to end.
- No model file was downloaded or inferred on a device. `llama.rn` binaries are present in the installed package, but runtime compatibility, memory use, model projector support and output quality are unverified.
- Billing, credits, Pro entitlement, ads and account services are not connected. Auto Cut and external model integration are intentionally deferred by Tiwa's latest instruction.
- UI layout, native Liquid Glass availability and Android Material behavior still need device/simulator review. The iOS source uses `expo-glass-effect` only when available; it is not a claim of native visual verification.

## Verification performed here

- `npx tsc --noEmit`: passed.
- `node --experimental-strip-types test-core.mjs`, `test-commands.mjs`, `test-export.mjs`: passed.
- Expo Router Android bundle: passed. Expo Router iOS bundle: passed. `--platform all` also attempted web, which failed on an absent `expo-sqlite` web wasm file; web is outside the requested mobile platforms.
- `npx expo prebuild --platform android --no-install`: passed, generating a native Android project.
- The previous x86_64 test build at `f732566` passed release lint and Android signature verification, installed on an Android 36 emulator and rendered onboarding. See Fidelity-review.md for the observed issue and remaining checks.

Reference docs: [Expo FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [Expo Audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/), [Expo Video](https://docs.expo.dev/versions/v58.0.0/sdk/video/), [llama.rn multimodal API](https://github.com/mybigday/llama.rn/), [Google Fonts repository](https://github.com/google/fonts/), and the model repositories pinned in `modelCatalog.ts`.
