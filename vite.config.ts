import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Libraries that rarely change go in chunks of their own, so a new deploy only re-downloads the
// app's own code, and a phone fetches the pieces side by side.
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            // @react-three/rapier is left out: the physics engine stays with the box, fetched when one opens
            { name: 'r3f', test: /node_modules[\\/](@react-three[\\/](?!rapier)|three-stdlib|postprocessing|n8ao|maath|camera-controls|troika-[^\\/]+|its-fine|zustand|suspend-react)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
})
