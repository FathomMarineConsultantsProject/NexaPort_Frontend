import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Logged request errors carry the login token, so the live site prints nothing to the console.
        minify: { compress: { dropConsole: true }, mangle: true, codegen: true },
      },
    },
  },
})
