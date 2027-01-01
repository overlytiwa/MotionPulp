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
