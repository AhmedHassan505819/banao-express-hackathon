# Memory House

A cosy, anime-style 3D memory palace that runs in the browser. Each room holds your memories, and you can arrange them however you like:

- **Keepsake boxes**: photos and little notes, kept together
- **Diaries**: dated entries, with photos
- **Time capsules**: fill one, pick a date, seal it. It stays locked (padlock, countdown, no peeking, no deleting) until that day
- **Photo frames**: one favourite photo on display, inside the 3D frame

Click a memory to open it, carry it through any door, and put it down on any glowing spot. Every door is a short cutscene. Everything is saved in your browser (photos in IndexedDB), so nothing is uploaded.

Built for the Banao Express hackathon.

## Controls
- **Drag** (or arrow keys) to look around. You never walk, only turn
- **Click a memory** to open it. Use "Carry it somewhere else" to pick it up
- **Click a glowing spot** (tables, shelves, sofa, bed, floor) to put it down
- **Click a door** to travel to the next room
- **＋ New memory** makes a new box, diary, capsule or frame

## Tech
- React Three Fiber (Three.js) + drei: physically lit rendering with soft shadows, window sunlight and dust
- @react-three/postprocessing: ambient occlusion, bloom, vignette, neutral tone mapping
- GSAP: door cutscenes
- Zustand: memories, saved in the browser; idb-keyval for photos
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
