# Memory House

A cosy, anime-style 3D house that runs in the browser. Look around each room, pick up keepsakes (a diary, a keepsake box, a time capsule), carry them through doors and put them away in another room. Every door is a short cutscene.

Built for the Banao Express hackathon.

## Controls
- **Drag** (or arrow keys) to look around. You never walk, only turn
- **Click an item** to pick it up. Click a glowing table to put it down
- **Click a door** to travel to the next room

## Tech
- React Three Fiber (Three.js) + drei: rendering, toon shading
- GSAP: door cutscenes
- Zustand: item state, saved in the browser
- Blender (scripted, headless): every 3D model, see `blender/build_props.py`

## Run locally
```bash
npm install
npm run dev
```

## Rebuild the 3D models
Needs Blender installed at `/Applications/Blender.app`.
```bash
npm run props               # all models
npm run props -- diary bed  # just some
```
