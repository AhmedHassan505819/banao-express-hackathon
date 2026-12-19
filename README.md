# Memory House

A cosy, anime-style 3D memory palace that runs in the browser. Everyone builds their own house, room by room, and fills it with memories. Every kind of memory opens in its own way:

- **Keepsake boxes**: a real box you look into. Add a photo (straight from your camera or from your files), a video, a voice note, a note or a little keepsake, and watch it fall in and land wherever it lands. Each thing takes its look from what you added: photos become polaroids with tape in the photo's own colour, videos become film strips, voice notes become cassettes. Rummage through the pile by hand: pick things up, push them aside, shake the box, click one to look at it closely
- **Diaries**: an open book. Write straight onto the page, stamp your mood, tape in a photo, then turn the page
- **Time capsules**: fill it with letters and keepsakes, choose when it opens, then press and hold to seal it. Until that day it stays locked: you can only shake it. When the day comes, twist the lid off
- **Photo frames**: drop in a photo and watch it develop like an instant photo
- **Memory jars**: voice notes kept as fireflies. Hold to record, tap a firefly to hear it again

Carry any memory through any door and put it down on any glowing spot. Every door is a short cutscene.

Built for the Banao Express hackathon.

## Moving in
The landing page shows a live room behind it. **Build your house** starts a short onboarding with Mochi: your name, your house's name, and your first room (its kind, colours and wallpaper change live behind the card). You move in to a house with a welcome box from Mochi and a few empty containers lying about, as if someone left them for you. New rooms also come with one or two. First-time tips walk you through looking around, opening a box, the house plan and Mochi. **Peek at a sample house** opens a furnished house full of memories instead.

Houses are saved in the browser, with no account needed. Signing in (optional, see below) keeps the house, with its photos and recordings, on every device.

## Mochi
Mochi is the house spirit. It wanders the room you're in, blinks, naps in the sunbeam and looks at you when you stand still. Click it for:
- **Pet**, **Feed** (it keeps track of how hungry it is), **Play fetch** (you throw the ball, Mochi brings it back) and **Nap time**
- **Find me a memory**: Mochi sniffs out an old memory in the room, its tail lights up, and the memory opens (unlocks at 1 heart)
- **Dance** (2 hearts) and **Got anything for me?** (3 hearts): once a day Mochi finds a keepsake and puts it in one of your boxes

Friendship grows with every interaction, up to five hearts.

## A room that feels lived in
- **Real sunlight**: the light through the window is raymarched haze, so the shafts carry the window bars, soften with distance, and fall on the floor as glowing panes. Dust drifts through them
- **A breeze**: gusts come and go at random, billowing the curtains and swaying the branch outside, whose leaf shadows dapple the sunlight
- **Weather**: clouds drift across the window and now and then pass over the sun, dimming the room
- **Visitors**: birds cross the sky, and every so often a magpie lands on the windowsill (click it to shoo it away)
- **Little things**: the wall clock keeps real time, and the plants lean in the air

## Build your own house
Open the **House plan** (button at the top, or press **M**) to see the whole house from above.

- Pick a room to see what is inside it, then travel straight there
- **Edit house** to build a new room on any dashed square next to an existing one: bedroom, living room, attic, study, library or sunroom, each fully furnished. Name it and choose its colours and wallpaper
- Doors appear wherever two rooms touch, and each room turns so its window faces the open air
- Rename, recolour or remove a room (it has to be empty, and you can't remove the room you're standing in)

Your house's button (top right) lets you sign in, visit the sample house or start a new house.

## Controls
- **Drag** (or arrow keys) to look around. You never walk, only turn
- **Click a memory** to open it. Use "Carry it somewhere else" to pick it up
- **Click a glowing spot** (tables, shelves, desks, chairs, floor) to put it down
- **Click a door** to travel to the next room
- **Click Mochi** to play
- **M** opens the house plan
- **＋ New memory** makes a new box, diary, capsule, frame or jar

## Tech
- React Three Fiber (Three.js) + drei: physically lit rendering with soft shadows; custom GLSL for the raymarched sunbeam, dust and swaying plants
- Rapier physics (@react-three/rapier) for the keepsake box
- Supabase (optional): sign-in and cloud saves
- @react-three/postprocessing: ambient occlusion, bloom, vignette, neutral tone mapping
- GSAP: door cutscenes and room fades
- Zustand: house and memories, saved in the browser; idb-keyval for photos
- Blender (scripted, headless): every 3D model, see `blender/build_props.py`; meshopt-compressed with glTF-Transform
- Type: Fredoka (headings), Nunito (interface), Caveat (your own words), self-hosted
- Keepsake cutouts, box art and the windowsill magpie from the HoarderBox asset pack; Mochi modelled in Blender

## Accounts (optional)
Without configuration everything stays in the browser. To let people sign in with Google or an email link and keep their house on every device:
1. Create a free project at supabase.com and run `supabase/schema.sql` in its SQL editor (a `houses` table and a private `memories` storage bucket, both limited to each person's own rows and files)
2. In Authentication, add the site's URL to the redirect URLs; enable Google if you want it
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (in `.env.local`, and in the Vercel project's environment variables)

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
