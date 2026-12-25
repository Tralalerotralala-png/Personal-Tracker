# Animation toolkit

This is the project's curated animation repository reference for contributors and coding agents. All 18 upstream repository identities were checked. They are not 18 installed libraries: only the pinned Ola source is integrated today.

## Repository index

| Tool | Upstream | Purpose | Tracker use |
| --- | --- | --- | --- |
| Remotion Skills | [remotion-dev/skills](https://github.com/remotion-dev/skills) | Agent guidance for video | Development only; review individual skill and Remotion licensing before use. |
| Motion Canvas | [motion-canvas/motion-canvas](https://github.com/motion-canvas/motion-canvas) | Animated explainers | Offline tutorials and developer-produced demos. |
| Motion | [motiondivision/motion](https://github.com/motiondivision/motion) | Layout transitions | Candidate for complex DOM layout motion; prefer vanilla JS API. |
| Ola | [franciscop/ola](https://github.com/franciscop/ola) | Smooth interpolation | Integrated for velocity-continuous media-case tilt. |
| Anime.js | [juliangarnier/anime](https://github.com/juliangarnier/anime) | Timelines and stagger | Candidate for deliberate multi-step case reveals and sprite sequences. |
| Manim | [ManimCommunity/manim](https://github.com/ManimCommunity/manim) | Math in motion | Offline educational renderings; Python toolchain, not a browser runtime. |
| Shifty | [jeremyckahn/shifty](https://github.com/jeremyckahn/shifty) | Tween playback and easing | Alternative for data visualization interpolation; do not duplicate Ola. |
| Two.js | [jonobr1/two.js](https://github.com/jonobr1/two.js) | Animated 2D vectors | Candidate for vector diagrams or procedural scenes. |
| Lottie Web | [airbnb/lottie-web](https://github.com/airbnb/lottie-web) | Vector playback | Optional locally authored vector assets; evaluate cost and accessibility. |
| TweenJS | [CreateJS/TweenJS](https://github.com/CreateJS/TweenJS) | Sequenced properties | Alternative tween timeline; avoid parallel tween engines. |
| LUME | [lume/lume](https://github.com/lume/lume) | 3D scenes with HTML | Prototype complex physical interfaces off the main path. |
| gifenc | [mattdesl/gifenc](https://github.com/mattdesl/gifenc) | GIF encoding | Optional offline sprite-animation exports. |
| Konva | [konvajs/konva](https://github.com/konvajs/konva) | Interactive canvas | Candidate for an advanced sprite or scene editor. |
| Blender | [blender/blender](https://github.com/blender/blender) | Rigging and animation | External asset authoring, render sprite slices; do not ship Blender itself. |
| Three.js | [mrdoob/three.js](https://github.com/mrdoob/three.js) | Animated 3D scenes | Optional dedicated 3D previews; use CSS/SVG for everyday objects. |
| Godot | [godotengine/godot](https://github.com/godotengine/godot) | Game animation systems | External prototype and asset tool; no engine in core PWA. |
| Babylon.js | [BabylonJS/Babylon.js](https://github.com/BabylonJS/Babylon.js) | 3D rendering | Alternative to Three.js for isolated 3D scenes. |
| Proton | [drawcall/Proton](https://github.com/drawcall/Proton) | Particle emitters | Optional restrained weather or achievement effects; cap particle counts. |

## Runtime integration

- Ola 1.2.2: [pinned revision b269059c570405421acfcc55c84b3347cbeb0674](https://github.com/franciscop/ola/tree/b269059c570405421acfcc55c84b3347cbeb0674), unmodified module at `js/vendor/ola.js`, original [MIT notice](../js/vendor/ola.LICENSE).
- Imported by the library's shelf-drag module to interpolate physical case rotation. Existing pointer translation, drop handling and Supabase persistence are unchanged.
- Local service-worker precache; no CDN request or npm install is needed. The wallpaper bundle does not import the shelf-drag module.
- Other entries are approved for evaluation, not automatically approved dependencies. Personal Tracker stays under MITNC-1.0 (see `LICENSE`). Vendor only permissive code (MIT, BSD, Apache-2.0, or equivalent) and keep its notice. Reimplement ideas from GPL, AGPL, LGPL, or source-available projects in new MITNC-1.0 code; do not paste those sources. Remotion Skills is not a blanket license for Remotion itself.

## Motion direction

Use pixel-aligned layers, restrained highlights, stepped silhouettes and connected shadows; make objects feel solid rather than floating stickers. Animate a readable physical interaction: lift, carry, orient, settle. Preserve hit targets, keyboard navigation, touch and reduced-motion settings. Do not animate layout continuously. Prefer CSS transitions and WAAPI for simple motion, one interpolation engine for a given interaction, and bounded frame loops that stop on teardown. Avoid shipping entire game engines for routine UI. Keep assets and animation code separate from private personal records.

## Verification

Run `npm test`, `npm run build:wallpaper` when shared wallpaper modules change, and desktop/mobile browser smoke tests. Test reduced motion, cancellation, navigation, offline reload and no extra external requests. Bump service worker version for new assets. Pin the exact upstream revision and retain its license if shipping code.
