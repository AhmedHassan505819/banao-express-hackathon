# Memory House

A cosy, anime-style 3D memory palace that runs in the browser. You design the house, room by room, and fill it with your memories:

- **Keepsake boxes**: photos, notes and little keepsakes (tickets, a cassette, a pressed rose…), kept together. Choose a gift box, heart box, shoebox, biscuit tin or old suitcase
- **Diaries**: dated entries, with photos
- **Time capsules**: fill one, pick a date, seal it. It stays locked (padlock, countdown, no peeking, no deleting) until that day
- **Photo frames**: one favourite photo on display, inside the 3D frame

Click a memory to open it, carry it through any door, and put it down on any glowing spot. Every door is a short cutscene. Everything is saved in your browser (photos in IndexedDB), so nothing is uploaded.

Built for the Banao Express hackathon.

## A room that feels lived in
- **Real sunlight**: the light through the window is raymarched haze, so the shafts carry the window bars, soften with distance, and fall on the floor as glowing panes. Dust drifts through them
- **A breeze**: gusts come and go at random, billowing the curtains and swaying the branch outside, whose leaf shadows dapple the sunlight
- **Weather**: clouds drift across the window and now and then pass over the sun, dimming the room
- **Visitors**: birds cross the sky, and every so often the magpie lands on the windowsill (click it to shoo it away)
- **Little things**: the wall clock keeps real time, and the plants lean in the air

## Build your own house
Open the **House plan** (button at the top, or press **M**) to see the whole house from above.

- Pick a room to see what is inside it, then travel straight there
- **Edit house** to build a new room on any dashed square next to an existing one: bedroom, living room, attic, study, library or sunroom, each fully furnished. Name it and choose its colours and wallpaper
- Doors appear wherever two rooms touch, and each room turns so its window faces the open air
- Rename, recolour or remove a room (it has to be empty, and you can't remove the room you're standing in)

From the start screen, **Build my own house** begins with a single empty room. **Reset** brings the furnished demo house back.

## Controls
- **Drag** (or arrow keys) to look around. You never walk, only turn
- **Click a memory** to open it. Use "Carry it somewhere else" to pick it up
- **Click a glowing spot** (tables, shelves, desks, chairs, floor) to put it down
- **Click a door** to travel to the next room
- **M** opens the house plan
- **＋ New memory** makes a new box, diary, capsule or frame

## Tech
- React Three Fiber (Three.js) + drei: physically lit rendering with soft shadows; custom GLSL for the raymarched sunbeam, dust and swaying plants
- @react-three/postprocessing: ambient occlusion, bloom, vignette, neutral tone mapping
- GSAP: door cutscenes and room fades
- Zustand: house and memories, saved in the browser; idb-keyval for photos
- Blender (scripted, headless): every 3D model, see `blender/build_props.py`; meshopt-compressed with glTF-Transform
- Type: Fredoka (headings), Nunito (interface), Caveat (your own words), self-hosted
- Keepsake cutouts, box art and the magpie mascot from the HoarderBox asset pack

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
npm run models:compress     # then compress them for the web
```
