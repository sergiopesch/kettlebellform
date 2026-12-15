# Product Assets

## Product screenshots

The [desktop](screenshots/studio.jpg) and [mobile](screenshots/studio-mobile.jpg) setup, [3D lab](screenshots/swing-lab.jpg), [comparison](screenshots/swing-comparison.jpg) and [clip import](screenshots/clip-workspace.jpg) images are browser captures. Files beginning with `kb-form-` show earlier designs.

## 3D assets and attribution

| Committed file | Content | Use |
| --- | --- | --- |
| [`src/assets/athlete.glb`](../src/assets/athlete.glb) | A skinned surface model derived from CC0 MakeHuman data | Movement lab **Body**, live **3D movement detail** and Swing lab **Athlete** |
| [`src/assets/atlas.bin`](../src/assets/atlas.bin) | A gzip-compressed adaptation of Z-Anatomy and BodyParts3D geometry | Movement lab and Swing lab anatomy layers |
| [Cruciate meshes](../src/data/cruciates.json) | Four Z-Anatomy ligament surfaces encoded by reflection, CC BY-SA 4.0 | [Knee study and sections](cruciates.md) |
| [Exercise thumbnails](../src/assets/moves) | Ten transparent Blender Cycles renders of the adapted atlas under CC BY-SA 4.0 | [Movement lab library and fallback](movement-lab.md) |

The atlas adaptation is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Gauthier Kervyn’s Z-Anatomy incorporates BodyParts3D by Kousaku Okubo at the Database Center for Life Science. See the [full credits, source licenses, changes and Blender rebuild](atlas.md). Keep the credits with redistributed atlas material. The [athlete guide](ATHLETE.md#asset-provenance) covers the separate MakeHuman asset. Normal development uses both committed files directly.

The [example swings](../src/lib/swingExample.ts) are generated from motion curves. Three.js adds a procedural kettlebell for those examples. The [pose image exporter](../src/lib/poseExport.ts) produces a 3840 × 2160 PNG from the visible 3D scene with a credit line. It excludes the source footage.

Running `npm run build:viewer` creates the ignored `dist-viewer/KB-FORM.html`. The [viewer build script](../scripts/build-viewer.mjs) embeds both models, the example lab, fonts, styles and license notices. The file is separate from the full app in `dist/`. See [offline examples](ATHLETE.md#offline-examples) for use and browser requirements.

## Framing guide and favicon

The setup image in `src/assets/demo-swing.webp` is a compressed copy of the existing ImageGen gym illustration in `public/demo-swing.png`. The current framing overlay and annotations are drawn by the app. The original red overlay in `docs/screenshots/demo-swing-overlay.png` remains a legacy reference. Live-camera landmarks come from local pose estimation.

The favicon in `public/favicon.svg` uses the same green chevrons as the header.

## British Maritime Command voice pack

Paths:

- `src/assets/coach-voices/v2/male-command/` — Harbour profile, 11 MP3 files.
- `src/assets/coach-voices/v2/female-command/` — Crown profile, 11 MP3 files.
- `src/data/coachVoiceManifest.v2.json` — candidate identity, disclosure, pinned local/upstream 1.7B model provenance, mastering metadata, transcript, byte length, duration, and SHA-256 for every file.
- `src/lib/coachVoiceAssets.ts` — statically enumerated Vite asset URLs and the exhaustive typed profile/message map; creating the map performs no network fetch.
- `scripts/master-coach-voice-pack.mjs` — deterministic mastering and manifest generation from an explicit private input directory.
- `scripts/verify-coach-voice-pack.mjs` — source-pack media, size, loudness, provenance, and integrity checks.
- `scripts/generate-coach-voice-references.py` — fail-closed future reference workflow that seals exact prompts, seeds, settings, authenticated runtime provenance, a staged-model content-tree attestation, candidate paths, and script hash before generation, then re-hashes the cached model before inference.

The committed `maritime-command-v2` candidate contains 22 distinct 24 kHz mono MP3 files—11 exact messages for each of two original, non-impersonating Qwen-designed British leadership voices—and totals 323,166 bytes. Male/female phrase totals are 19,300/19,133 ms (0.87% delta), with a 0.036 LU mean-loudness gap. The browser fetches only explicit Vite-hashed same-origin assets, streams each under a fixed 15-second deadline and exact manifest-sized ceiling, and verifies `audio/mpeg`, byte length, and SHA-256 before decoding with Web Audio. There is no runtime speech model, provider call, server function, credential, microphone, or arbitrary asset URL. Accent, energy, naturalness, and intelligibility remain pending blind human listening approval.

VoiceDesign references, raw WAV generations, reusable clone prompts or embeddings, tokens, and credentials belong only in the gitignored `.voice-private/` release archive. They are not application assets and must never be committed or deployed. The exact historical v2 VoiceDesign instruction was not persisted. The new reference generator prevents that gap for future rounds by requiring a private, SHA-256-bound receipt before inference; it does not retroactively reconstruct the v2 prompt or replace human listening. Pinned local/upstream model provenance, the semantic shared brief, mastering constraints, fallback behaviour, and human listening sign-off are documented in [British Maritime Command voice pack](./VOICE_PACK.md).

## Anatomy guide

The [hip hinge](../src/assets/hinge-chart.webp) and [swing sequence](../src/assets/swing-atlas.webp) are native 4K Blender renders made from the [Swing lab rig](rendering.md). Both work without WebGL. They incorporate Z-Anatomy and BodyParts3D geometry and share the [adapted atlas license and credits](atlas.md) under CC BY-SA 4.0.

## Generated runtime assets

`npm ci` creates the ignored `public/vendor/mediapipe/0.10.35/` and `public/models/` directories. The WASM loader and binary are copied from the exact locked npm dependency. The revisioned pose model is downloaded during installation and accepted only when it is exactly 9,398,198 bytes and matches the SHA-256 digest recorded in `scripts/prepare-model-assets.mjs`. The streamed response has a 60-second deadline and the same 9,398,198-byte declared/actual ceiling. Cleanup inspects at most 512 directory entries and removes at most 16 exact-pattern, regular, single-link temporary files per run, only after they are 24 hours old and their recorded owner PID is definitively dead.

These generated runtime files are included in the production build and served from the application origin; they are intentionally not committed as duplicate binary artifacts.
