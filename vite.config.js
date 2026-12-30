import { defineConfig } from 'vite'

// itch.io serves the game from a sub-folder, so every path has to be relative.
export default defineConfig({ base: './', build: { target: 'es2022', assetsInlineLimit: 0 } })
