# Ridgeline: desert sniper (range with realism pass)

Browser sniper game in three.js. No build step; all geometry, textures and audio are generated in code.

    npm run dev        # http://localhost:5173 (use your computer's LAN address on a phone)
    npm run playtest   # needs Playwright; plays via real mouse, keyboard and touch input
                       # or one part: node tools/playtest.mjs shoot|react|phone|soak|perf

**Controls:** mouse aims, right-click scopes (tap toggles, hold holds), click fires, Shift holds breath, wheel zooms 4/8/12x,
R reloads, Space or Tab for binoculars, H hides the hold readout, M mutes, Esc pauses. Phones get on-screen buttons; dragging from BREATH also aims.

**Your soldier:** type a name on the start card and it is sewn onto the chest, helmet and back tapes (saved in your browser). "Inspect soldier" lets you drag to turn, scroll or pinch to zoom.

**Tuning:** Esc > Tuning has live sliders, saved in your browser. "Copy changes" gives JSON to paste into `js/tuning.js`, which holds every feel value.

`?fps` shows a frame counter. `?res=0.5` pins render resolution (otherwise it drops automatically on slow GPUs). `?low` forces the lighter phone settings.

| File | Role |
|---|---|
| `js/tuning.js` | all feel values, slider list |
| `js/terrain.js` | heightmap, road loop, blocks, scatter |
| `js/ballistics.js` | bullets, wind, hit tracing, hold calculation |
| `js/scope.js` | aim, sway, breath, recoil, bolt, zoom, camera |
| `js/vehicles.js`, `js/people.js` | technicals, infantry, animation, AI |
| `js/geo.js`, `js/materials.js` | sculpting (distance fields to mesh), primitive merging, shared surface shaders |
| `js/soldier.js` | player body, gear, rifle, name tapes, bolt animation |
| `js/props.js` | village detail, firing position, brass, tyre tracks and footprints |
| `js/sky.js`, `js/post.js` | sky, mountains, air; HDR bloom, eye adaptation, haze, scope optics |
| `js/effects.js` | pooled particles, explosions, debris |
| `js/hud.js`, `js/audio.js`, `js/input.js` | HUD and tuning panel, synthesised sound, mouse/keyboard/touch |
| `js/main.js` | scene, consequences, scoring, loop |

`vendor/three.module.min.js` is three.js 0.188.0 (MIT), minified with esbuild.
