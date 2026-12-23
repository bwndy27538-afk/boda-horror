# Boda Horror — state notes (written 2026-12-23 21:08 EET)

## Links
- Site: https://bwndy27538-afk.github.io/boda-horror/
- APK:  https://bwndy27538-afk.github.io/boda-horror/boda-horror.apk  (WebView wrapper -> live URL, signed, com.boda.horror)
- Source of truth build: /workspace/horror  (mirror pushed to /workspace/ghrepo -> GitHub Pages)

## Deploy
- `cp -r src index.html /workspace/ghrepo/ && cp assets/*.glb /workspace/ghrepo/assets/ && cd /workspace/ghrepo && git add -A && git commit -m ... && git push`
- Pages takes ~1-2 min; use `?v=N` to bust cache.
- GitHub PAT lives only in /workspace/ghrepo git remote. REVOKE when done pushing and tell parent.

## Assets / licences
- assets/soldier.glb, assets/michelle.glb — three.js examples models, Mixamo rigs, royalty-free. Attribution line is in the menu.
- michelle.glb is used for the ghost only (she looked cartoonish as a player).
- All four playable characters = soldier body + tint (CHAR_GEAR in app.js, CHARS in game.js). Still not four distinct people.

## Rig code (src/world.js)
- Characters.load(): loads both glbs, normalises scale by skeleton height (1.72 / top bone Y).
- Characters.spawn({body,tint,opacity,shape}): clones, tints, applies applyShape(), poses mixer once (mixer.update(0)) BEFORE measuring foot offset — the bind pose lies about height and grounding is wrong without that.
- applyShape(): flayed = long arms (1.45x), short right leg, hunch; zombie = thin/hunched; neighbour = bigger upright; ghost = long arms.
- Do NOT clamp the foot offset: an earlier |lowest|>0.9 clamp cancelled a correct correction and left the female rig 1.9 m underground.

## Perf
- 844x390: 41 draw calls, 36.1k triangles. Software-rendered test browser: 16.7-17.5 fps (not representative of a phone GPU).
- `?fps=1` shows fps / scale / calls / tris overlay.
- tuneResolution() in app.js scales pixel ratio 1.0 -> 0.55 to hold frame rate.

## Jump scare (done 2026-12-24)
- assets/head.glb (Lee Perry-Smith scan, CC-BY, from three.js examples) + assets/head_col.jpg diffuse.
- World.Head loads it, normalises to 1 unit tall, centres it, and swaps in MeshBasicMaterial({map, color 0x3a3a3a, fog:false}) so the flashlight cannot blow it out.
- Game.faceLunge(): if scareHead exists, headT=0.85, head rushes camera-local z -1.95 -> -0.77, scale baseScale*(0.32->0.95), strobe, vignette #vig, shake, scream. DOM canvas face stays only as a fallback.
- CRITICAL: scale must be World.Head.baseScale * factor. setScalar() alone overrides the normalisation and makes the head ~8x too big.
- Preload in app.js at boot (World.Head.load) so the first scare is not skipped.
- Limits: the scan has closed eyes (reads "dead", not "screaming"); the red eye spheres at local (x +-0.078, y 0.085, z 0.372) do not read yet.

## Known weak points (next work)
2. Four genuinely distinct characters (currently one body, four tints). Options checked 2026-12-24: only account-free realistic rigs reachable are three.js soldier + Michelle; KayKit (CC0) has rigged characters but stylised; Sketchfab/Quixel/Mixamo need an account. Next step chosen: per-class gear attached to bones (helmet lamp, doctor coat+mask, hood, vest) on the real rig.
3. On-phone fps measurement (needs the APK on his Realme 6i).
4. First-run path verified on the live site in a fresh profile 2026-12-24 00:07 (2.5 s boot, models 2.6 s, no console errors, no failed requests). Favicon inlined; the two 404s are gone.

## Test harness
/workspace/test: serve.js (:8099 serves /workspace/horror), cap.js (captures char screen, chasers, scare face at 844x390 into /downloads), prev5.js (per-character preview check), meas.js (rig measurements).
