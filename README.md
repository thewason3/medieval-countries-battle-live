# Batalla Medieval de Países — TikTok LIVE 3D (8 vs 8)

Juego 3D vertical **9:16 (`1080×1920`)** en **Three.js + TypeScript** para **TikTok LIVE**: dos castillos medievales (**Bando Azul vs. Bando Rojo**, 8 países por bando) chocan a través de un río y 3 puentes de piedra.

- **Comentar un país** (`Venezuela`, `Colombia`, `México`, `Argentina`, `Perú`, `Chile`, `España`, etc.) → Spawnea un **Soldado Medieval** con la bandera y `@usuario` en el bando de ese país.
- **Likes (cada 40)** → **Lluvia de Flechas de Fuego 🔥**.
- **Regalos por niveles:**
  - 🌹 **1–9 monedas** → Escuadrón **x5 Caballeros**
  - 🍩 **10–49 monedas** → **Oso de Guerra Blindado 🐻**
  - 🐕 **50–299 monedas** → **Gigante Medieval 👹** (lanza enemigos por los aires)
  - 🦁 **300+ monedas** → **Dinosaurio T-Rex Colosal 🦖** + narrador TTS en español

---

## 1. Jugar y probar en navegador (con Bot Simulador)

```bash
npm install
npm run dev
```

Abre `http://localhost:5174` y haz clic en **`⚔️ INICIAR BATALLA`**.
- **Atajos:** `1`–`4` invocan Escuadrón/Oso/Gigante/T-Rex para **Azul**, `5`–`8` para **Rojo**, `Tab` abre el panel **`⚙️ LIVE`**.

---

## 2. Conectar a TikTok LIVE

### Opción A: TikFinity Desktop *(Recomendado)*
1. Abre **TikFinity Desktop** conectado a tu cuenta de TikTok LIVE (`ws://127.0.0.1:21213`).
2. Presiona `Tab` (`⚙️ LIVE`) y pulsa **`TikFinity (21213)`**.

### Opción B: Conexión Directa (`@usuario` con `tiktok-live-connector`)
1. Inicia el juego + servidor Bridge Node.js (`ws://127.0.0.1:8788`):
   ```bash
   npm run dev:all
   ```
2. Abre `⚙️ LIVE` (`Tab`), ingresa tu `@usuario` y pulsa **`Conectar @Usuario`**.

---

## 3. Personalizar países o subir tus propios modelos `.glb`

- **Países y regalos:** edita [`config/factions.json`](config/factions.json).
- **Modelos 3D propios (opcional):** si colocas archivos `.glb` en `public/models/` con los nombres `soldier.glb`, `bear.glb`, `giant.glb` o `trex.glb`, el juego los carga automáticamente en lugar de las mallas procedurales.
