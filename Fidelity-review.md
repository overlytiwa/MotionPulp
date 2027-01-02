# MotionPulp design fidelity checkpoint

Source base is GitHub commit `b6d333f850b4cb8dd84abfdf16fd297c71350dd7`. The approved specifications are the Library Design Kit v1, Studio prototype v1, Android editor light and dark PNGs, the Projects comparison and the editor comparison. The recovered kit contains the original platform token file, screen PNGs, presentation boards and prototype source.

## Implementation in this checkpoint

- Projects and Favorites use the approved two-column image geometry, compact Android app bar, Material tab indicators, bottom-end Create project action, project details sheet and persistent favorite state. Cards use user media and timeline duration.
- New Project and Add More share a device gallery backed by the native media library. The Videos and Images tabs filter by All or a real device folder. Selection is numbered across tabs and folders. The OS picker is available for users who prefer granting access to selected files. Imports finish copying into the project vault before the project or its media library updates, and do not insert clips into the timeline. Audio and custom font imports also wait for their file copies.
- The editor uses a fixed playhead and time ruler, aligned lane headers, actual native frame samples, PCM waveforms, separate media library, track controls and the labeled Export action. iOS uses one animated glass selection, and Android uses a separate tonal icon indicator and label.
- Speed and volume use native sliders. Crop has four handles, a grid and aspect presets. The preview and export receive the normalized crop. Clip deletion, duplication and replacement preserve the main video sequence, and audio extraction mutes the original audio as part of the same undoable operation.
- Native metadata reads display orientation when importing. A project's first video determines its stored source canvas. The manual ratio setting takes precedence. Preview and both native layered and single-clip export requests share that effective canvas. Output dimensions use even pixel counts.
- Settings now has its own stack under the tabs. The theme and model overview use the approved hierarchy. The model detail state uses real installed files, storage, download and verification progress. Local AI remains limited to one validated editing command per request.
- The first-run screen uses the approved platform layouts, Press artwork and three photographs from the design kit. Its primary action respects the bottom safe-area inset. Android navigation glyphs follow the app's theme through the window insets controller.

## Review gate

The x86_64 APK from `f732566` passed release lint and Android signature verification. It installed and rendered the first-run screen on an Android 36 software emulator. The three-button navigation bar covered part of the primary action, and the screen differed from the approved layout. The onboarding and system-bar changes above need a fresh installed-app check.

TypeScript, project and export contract tests, and Expo Router JS bundles can be checked independently of rendering. The Android software emulator and native compiler require separate checks. On a device, compare Projects empty and populated, library and picker, the stacked editor in both themes, crop, speed, settings and model states against the source kit. Check standalone and layered MP4 dimensions using the rotation-tagged portrait, landscape and odd-aspect original clips. Check persistence after reopening and confirm stack order in the rendered file.

Full fidelity is pending device review. Some contextual panels and settings drill-downs, and advanced rendering effects remain incomplete. The renderers still need runtime verification of crop geometry, linked and mixed audio, overlapping layer order and actual MP4 dimensions. The iOS layer compositor currently renders image and text overlays over video layers. Local model runtime and visual analysis still need hardware verification.

## Device feedback revision

The approved kit images were opened for iOS light, iOS dark, Android light and Android dark before the corresponding layout work. Paths below are relative to `MotionPulp/Screens/<platform>-<appearance>/`. Tiwa's later instructions supersede the reference's empty-editor copy, unlabeled iOS tools, gray dark pages and generic crop ratios.

| App surface | Approved reference | Implementation |
| --- | --- | --- |
| Projects | `03-Projects.png` | `ProjectGallery`. iOS places the sky-blue glass Create Project action above the grid and groups search and sort in one glass control. Android retains its extended FAB. |
| Project Details | `30-Details.png` | `ProjectGallery` and `NativePanel`. Platform sheet, thumbnail and metadata, inline name field, compact save control and existing project actions. |
| Settings overview | `05-Settings.png` | `src/app/(tabs)/settings/index.ios.tsx`. SwiftUI Form rows, actual values, colored symbols, compact grouped surfaces and native switch. |
| Models and device storage | `37-Models.png`, `46-Device.png` | `ModelsPanel` and `preference/[name]`. Model status reads installed files, connectivity and actual storage. |
| Editor, empty state and audio tools | `09-Empty.png`, `11-Editor.png`, `12-Edit.png`, `17-Audio.png`, `28-Stack.png` | `ClipPreview`, `EditorTimeline`, `MediaThumb` and editor screen. Native playback clock, restored frame extraction, actual audio files and labeled contextual controls. |
| Text and canvas engagement | `14-Text.png` | `CanvasControls`, editor and native sliders. Selection follows layer order, live transform drafts commit to project history and the native keyboard reserves editing space. |
| Fonts | `15-Fonts.png` | `FontPanel` and `NativePanel`. Platform sheet and real font previews loaded from installed files or the licensed catalog. |
| Aspect ratio | `18-Ratio.png` | `AspectPanel`. Native modal presentation, true ratio outlines and separate width and height fields. |

CapCut documents selecting the source clip before extracting audio, positioning a freeze at the playhead, and dragging or pinching overlays in the preview. iMovie records voiceover from the playhead and requests microphone access when the user chooses recording. MotionPulp keeps those interactions within its approved layout. [CapCut audio extraction](https://www.capcut.com/resource/how-to-remove-or-mute-audio-from-a-video), [CapCut freeze frame](https://www.capcut.com/resource/how-to-freeze-frame-a-video-in-capcut), [CapCut overlays](https://www.capcut.com/resource/how-to-add-capcut-overlays), [iMovie voiceover](https://support.apple.com/guide/imovie-iphone/kna9d75972dd/ios).

Expo Video's iOS rate setter writes `AVPlayer.rate`. The editor writes it only during explicit playback, and the native clock no longer drives repeated seeks. Expo Audio exposes a native `setPlaybackRate` method while the underlying `playbackRate` property is read-only. [Expo Video](https://docs.expo.dev/versions/latest/sdk/video/), [Expo Audio](https://docs.expo.dev/versions/latest/sdk/audio/).

Adjust, Reverse and Mask still need matched native preview and export implementations. Their unapplied controls are absent from this checkpoint. Blur and a full Android custom color panel need approved interaction references. The kit shows the older media picker for project creation. A name-only creation reference is needed before replacing that screen. Secondary Settings pages outside the model flow still require a separate reference comparison. The iOS custom color control is the OS color picker, and the Android compact palette uses the fixed app scheme.

## Timeline audio and library feedback

| App surface | Approved reference | Implementation |
| --- | --- | --- |
| Linked audio and separate audio clips | `17-Audio.png` in each platform and appearance | `EditorTimeline` selects the teal waveform as linked audio. `Editor` opens the approved Audio dock and uses the source clip's volume for linked audio. Independent clips keep their trim handles and have independent volume. Extract is an explicit operation. |
| Media Library | `10-Library.png` in each platform and appearance | `MediaLibrary` keeps the full-page presentation requested after the kit. Tiwa's latest instruction replaces the old per-item Insert action with a single tap on the existing thumbnail card. Add More remains an import into the library. |

The picker selection state in `07-Picker.png` belongs to device import. The kit does not show a batch-selection state or confirmation for insertion from Media Library. That state needs approval for both platforms. This revision debounces individual insertion until the library closes.

iMovie exposes audio adjustments after selecting the timeline clip and requires a separate action to detach its source audio. CapCut also treats extraction as an explicit action. Inserting video targets the playhead and places overlays on a separate layer. [iMovie audio adjustments](https://support.apple.com/guide/imovie-iphone/knabf616edbf/ios), [iMovie edit audio clips](https://support.apple.com/guide/imovie-iphone/knaddae6c843/ios), [iMovie insert footage](https://support.apple.com/guide/imovie-iphone/knac787725/ios), [CapCut extract audio](https://www.capcut.com/resource/how-to-remove-or-mute-audio-from-a-video), [CapCut overlays](https://www.capcut.com/resource/how-to-add-capcut-overlays).

Timeline feedback is triggered by a direct scrub crossing a major ruler mark or beat. Android sliders emit native feedback at coarse detents. SwiftUI sliders use system feedback on supported hardware. Playback, momentum scrolling and programmatic seeks do not use the timeline scrub feedback path. [Apple playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics), [Expo Haptics](https://docs.expo.dev/versions/latest/sdk/haptics/).

## Model detail and canvas export revision

| App surface | Approved reference | Implementation |
| --- | --- | --- |
| Installed, available and large models | `38-ModelInstalled.png` through `40-ModelLarge.png` for each platform and appearance | `ModelsPanel` keeps the centered identity, iOS inset grouping, Android flat metadata rows and platform action treatment. Device & storage uses a native stack push. |
| Download, pause, retry and waiting | `41-Download.png` through `44-Waiting.png` for each platform and appearance | `modelDownloads` keeps transfer state across navigation. Native transfer progress supplies the card. Wi-Fi-only requests wait and can resume while the app is active. Pause preserves Expo resume data, and cancel discards incomplete files. |
| Delete model | `45-DeleteModel.png` for each platform and appearance | `ModelsPanel` uses the existing SwiftUI and Material bottom-sheet bridges. Installed model files can be deleted after confirmation. Projects stay in the project vault. |
| Track order and visibility | `29-Tracks.png` for each platform and appearance | `TracksPanel` uses native sheet presentation with the approved visual layer and audio groups. The linked main track keeps its position. |
| Canvas image | Existing Image action and `10-Library.png` | The existing image selection now passes its local URI into both native compositors. Media3 center-crops the still and AVFoundation places a short encoded still behind the clips for the length of the project. Both use the same canvas dimensions as the editor. |

CapCut treats the canvas background as a fill behind resized footage and includes it in video export. iMovie demonstrates reviewing layered changes in the viewer before sharing. [CapCut canvas background](https://www.capcut.com/tools/change-video-background), [iMovie overlays](https://support.apple.com/guide/imovie-iphone/kna831efee4d/ios).
