import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Un seul fichier HTML : le jeu s'ouvre partout, même hors ligne.
export default defineConfig({ plugins: [react(), viteSingleFile()] })
