# Font pack — Ocarliz Profile Renderer

Bundled fonts: Inter Regular/SemiBold/Bold (OTF), Lato Regular/Bold (TTF), and DejaVu Sans (TTF fallback).

Recommended family: **Inter**. Use Regular for values/body text, SemiBold for labels, and Bold for names/rank.

Example with `node-canvas` (paths and extensions match the files in this folder):
```js
import { registerFont } from 'canvas';
registerFont('./fonts/Inter-Regular.otf', { family: 'Inter', weight: '400' });
registerFont('./fonts/Inter-SemiBold.otf', { family: 'Inter', weight: '600' });
registerFont('./fonts/Inter-Bold.otf', { family: 'Inter', weight: '700' });
ctx.font = '700 42px Inter';
```

Suggested sizes at native 2560×1440 scale: Type 1 name 38–46 px, body 20–25 px, labels 15–18 px; Type 2 name 42–52 px, body 23–29 px, labels 17–21 px. Scale proportionally if rendering at another resolution.
