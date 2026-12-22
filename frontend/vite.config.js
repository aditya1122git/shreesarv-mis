import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({plugins:[react()],server:{port:5173,strictPort:true,proxy:{'/api':'http://127.0.0.1:5000','/health':'http://127.0.0.1:5000'}},build:{rollupOptions:{output:{manualChunks:{'vendor-react':['react','react-dom','react-router-dom'],'vendor-charts':['recharts'],'vendor-attendance-charts':['chart.js']}}}}})
