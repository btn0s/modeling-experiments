import { defineConfig } from 'vite';
export default defineConfig({
  publicDir: false,
  resolve: { alias: [{ find: /^three$/, replacement: 'three/webgpu' }] }
});
