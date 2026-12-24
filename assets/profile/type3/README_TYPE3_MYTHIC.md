# OCARLIZ PROFILE TYPE 3 — MYTHIC MOTION (26 GIF SKINS)

## What is included
- 26 unique Mythic animated profile skins.
- 26 PNG poster/fallback images.
- Each GIF: 2560 × 1440 px, 10 frames, 120 ms/frame, infinite loop.
- One shared Type 1 QHD profile layout and coordinate map.
- Dynamic avatar, member data, rank badge and XP progress are rendered at runtime.
- Type 1, Type 2, 7 rank badges, and existing font assets are retained in the flagship ZIP.

## 26 Mythic skins
01 Arcanum Sovereign — arcane sigils and orbiting runes
02 Celestial Seraph — radiant halo and star glints
03 Eternal Phoenix — rising embers and feather sparks
04 Abyssal Leviathan — deep-sea bubbles and tidal glow
05 Verdant Dryad — floating leaves and green fireflies
06 Lunar Kitsune — moonlit wisps and foxfire motes
07 Sakura Empress — sakura petals and soft glimmers
08 Void Monarch — dark-matter orbit and void sparks
09 Solaris Deity — solar corona and traveling flares
10 Frost Valkyrie — snow crystals and frost shimmer
11 Crimson Oni — ember drift and seal pulse
12 Thunder Titan — controlled lightning filaments
13 Nebula Oracle — nebula dust and constellation paths
14 Crystal Empress — prism refraction and crystal glints
15 Ocean Nymph — pearlescent bubbles and water motes
16 Inferno Warden — flame wisps and molten sparks
17 Starborn Knight — starlight trails and arc flashes
18 Spirit Guardian — spirit fireflies and forest shimmer
19 Chrono Alchemist — clockwork orbit and time particles
20 Shadow Reaper — shadow wisps and spectral sparks
21 Divine Lotus — lotus petals and sacred light
22 Tempest Drake — storm filaments and charged dust
23 Mystic Butterfly — iridescent wingbeat motes
24 Cosmic Wolf — cosmic dust and orbiting stars
25 Radiant Eclipse — eclipse corona and light sweep
26 Singularity Crown — singularity rings and prismatic sparks

## Resolution and GIF quality
- Canvas is QHD 2560 × 1440 (16:9), consistent with the existing Type 1/2 profile coordinates.
- This is not native UHD 3840 × 2160. Upscaling the source would enlarge pixels but would not create true 4K detail.
- GIF is limited to 256 colors per frame. PNG posters are included for sharper static previews.
- Each animation loops indefinitely and contains 10 actual frames.

## Modules
1. `gifwrap` — reads and writes multi-frame GIFs, exposes frame bitmap data, frame offsets, frame delays and loop metadata.
2. `@napi-rs/canvas` — draws profile text, avatar, rank emblem and XP fill on every frame.
3. `FFmpeg` — converts the final animated GIF to MP4 for WhatsApp's GIF-style playback.
4. `Baileys` — sends the MP4 with `gifPlayback: true`.

Install Node dependencies:
```bash
npm install gifwrap @napi-rs/canvas
```
FFmpeg must also be installed and available on `PATH` (or pass a custom executable path to the renderer's converter).

## Animation-preservation workflow
1. `GifUtil.read(templatePath)` reads all animation frames.
2. Optimized partial GIF frames are composited onto a full-size canvas using their x/y offsets.
3. `@napi-rs/canvas` adds the same dynamic member data to each full frame.
4. `GifFrame` objects are rebuilt with the original delay in centiseconds.
5. `GifUtil.quantizeSorokin()` harmonizes the frame palette.
6. `GifCodec.encodeGif(..., { loops: 0 })` writes an infinite-loop GIF.
7. FFmpeg converts the final GIF buffer into MP4.
8. Baileys sends the MP4 with `gifPlayback: true`, so WhatsApp displays it as looping GIF-style media.

Do not do `loadImage(template.gif)` followed by `canvas.toBuffer('image/png')`: that only exports one frame and permanently flattens the animation.

## Folder layout
```text
src/
  canvas/
    profile/
      type1/                       # 23 static QHD skins
      type2/                       # 23 static QHD skins
      type3/
        skins/                     # 26 animated GIFs + 26 PNG posters
        catalog_type3.json
        coordinates_type3.json
        README_TYPE3_MYTHIC.md
      rank-badges/                 # 7 transparent rank assets
      fonts/                       # Inter, Lato, DejaVu Sans
  integration/
    type1-profile-renderer.js
    type2-xp-rank-renderer.js
    type3-gif-renderer.js
```

## WhatsApp send example
```js
const gifBuffer = await renderType3ProfileGif({ ... });
const mp4Buffer = await convertGifBufferToMp4(gifBuffer);

await sock.sendMessage(jid, {
  video: mp4Buffer,
  gifPlayback: true,
  caption: 'MYTHIC PROFILE',
  mimetype: 'video/mp4'
});
```

The renderer and WhatsApp example are included under `integration/`.
