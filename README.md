# Reco•Mendy

<p align="center">
  <img src="public/Reco-mendyv3.png" width="360" alt="Reco-Mendy Logo">
</p>

Reco•Mendy es un sistema web de recomendación multi-género con explicaciones generadas por un LLM local. Recomienda **películas, series, videojuegos, música, software y rutinas de gimnasio**, combinando API externas, algoritmos de ponderación y modelos de lenguaje/embeddings ejecutados localmente con Ollama.

Esta guía explica cómo instalarlo y probarlo de punta a punta.

**Demo en video:** [youtu.be/WG7M205goEI](https://youtu.be/WG7M205goEI)

---

## 1. Requisitos previos

| Herramienta | Detalle |
|-------------|---------|
| **Node.js 20+** | [nodejs.org](https://nodejs.org) |
| **pnpm** | Obligatorio. `npm` y `yarn` están bloqueados por el hook `preinstall` de `package.json`. Si no lo tenés: `corepack enable` |
| **Ollama** | [ollama.com](https://ollama.com), corriendo en `http://localhost:11434` |
| **PocketBase 0.39.5** | Binario no versionado (~31 MB): descargá PocketBase 0.39.5 y colocalo en `scripts/pocketbase/pocketbase.exe` (Windows) o en el binario de tu sistema operativo |
| **Claves de API** | Ver [Configuración](#3-configuración). TMDb es necesaria para películas/series; IGDB para videojuegos; el resto es opcional |

Descargá los modelos de Ollama (una sola vez):

```bash
ollama pull phi3
ollama pull nomic-embed-text
```

> `phi3` se usa para generar explicaciones y recomendaciones de software; `nomic-embed-text` para embeddings (búsqueda semántica y recomendación cruzada). En CPU las respuestas de `phi3` pueden tardar unos segundos.

---

## 2. Instalación

```bash
pnpm install
```

Copiá el archivo de entorno de ejemplo y completá tus claves:

```bash
# Git Bash / bash
cp .env.example .env.local

# PowerShell
Copy-Item .env.example .env.local
```

> El archivo `.env.local` está en `.gitignore`: nunca se sube al repositorio.

---

## 3. Configuración

Todas las variables viven en `.env.local`. El detalle completo está comentado en `.env.example`.

| Variable | Para qué sirve | Valor local típico |
|----------|----------------|--------------------|
| `NEXT_PUBLIC_BASE_URL` | URL pública de la app; se usa para habilitar orígenes de desarrollo | `http://localhost:3000` |
| `INTERNAL_BASE_URL` | Fetches internos entre rutas API del servidor | `http://127.0.0.1:3000` |
| `PB_URL` | URL de PocketBase que usa el proxy `/pb` del servidor | `http://127.0.0.1:8090` |
| `NEXT_PUBLIC_POCKETBASE_URL` | Fallback de PocketBase para rutas legacy | `http://127.0.0.1:8090` |
| `TMDB_API_KEY` | Películas y series ([themoviedb.org/settings/api](https://www.themoviedb.org/settings/api)) | — |
| `IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET` | Videojuegos, vía Twitch ([dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps)) | — |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Captcha de login/registro ([Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/)) | En local podés usar las claves de prueba de Cloudflare (ver `.env.example`) |
| `EXERCISEDB_API_KEY` | GIFs de ejercicios del gimnasio (opcional; se pueden separar varias con `\|`) | — |
| `APIFY_API_TOKEN` | Solo si querés regenerar el catálogo de software (scraper) | — |

**Notas**

- El navegador nunca habla directo con PocketBase: `next.config.ts` reescribe `/pb/*` hacia `PB_URL`. Así funciona igual en `localhost`, en la red local y detrás de un túnel, sin problemas de mixed content.
- Con las claves de prueba de Turnstile (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`) el captcha siempre pasa, ideal para probar en local.
- El recomendador de música usa la API pública de Deezer y el de videojuegos la de IGDB (requiere las credenciales de Twitch).

---

## 4. Levantar la aplicación

```bash
pnpm dev
```

Ese comando levanta en paralelo las tres piezas con `concurrently`:

1. **Next.js** (desarrollo, puerto 3000)
2. **Ollama** (`ollama run phi3`)
3. **PocketBase** en `http://127.0.0.1:8090` (aplica las migraciones de `scripts/pocketbase/pb_migrations/` si es la primera vez)

Abrí **http://localhost:3000**.

También podés correr cada servicio por separado:

```bash
pnpm next:dev   # solo Next.js
pnpm backend    # solo PocketBase
pnpm ollama     # solo Ollama
```

### Comandos disponibles

| Comando | Qué hace |
|---------|----------|
| `pnpm dev` | Next.js + Ollama + PocketBase en paralelo |
| `pnpm next:dev` | Solo Next.js en desarrollo |
| `pnpm backend` | Solo PocketBase en `0.0.0.0:8090` |
| `pnpm ollama` | Solo Ollama con `phi3` |
| `pnpm test` | Ejecuta la suite de Vitest (no necesita servicios externos) |
| `pnpm lint` | ESLint |
| `pnpm build` | Build de producción |
| `pnpm start` | Sirve el build de producción |
| `pnpm index` / `pnpm index:reset` | Genera / regenera los embeddings de software (ver [sección 6](#6-recomendador-de-software-rag)) |
| `pnpm tunnel` | Expone el puerto 3000 con `ngrok.exe` (opcional; requiere `ngrok.exe` y tu propia URL de ngrok: pasala con `--url` o configurá `NEXT_PUBLIC_BASE_URL` con la URL del túnel) |

> En Linux/macOS reemplazá el script `backend` por `./scripts/pocketbase/pocketbase serve --http=0.0.0.0:8090` (y dale permisos de ejecución al binario).

---

## 5. Crear un usuario y probar los roles

1. Entrá a **http://localhost:3000/login** y elegí **Registrarse**.
2. Completá email, contraseña (mínimo 8 caracteres) y el captcha.
3. La cuenta nueva se crea con rol **`free`** (el rol lo controla un hook de PocketBase; un usuario no puede auto-asignarse otro plan por API).

### Planes

| Rol | Recomendaciones por día | Explicación LLM / slot semántico | Categorías |
|-----|-------------------------|----------------------------------|------------|
| `free` | 7 | No | Películas, series, videojuegos |
| `mid` | 20 | Sí | + Software |
| `pro` | Sin límite | Sí | + Gimnasio y Música (en fase de pruebas) |

El limite diario se controla en `app/api/auth/usage/route.ts`.

### Cómo probar los planes MID y PRO

1. Creá un superusuario de PocketBase (desde la raíz del proyecto):

   ```powershell
   .\scripts\pocketbase\pocketbase.exe superuser upsert admin@localhost.test "cambia-esta-contrasena"
   ```

   En Linux/macOS: `./scripts/pocketbase/pocketbase superuser upsert admin@localhost.test "cambia-esta-contrasena"`.

2. Con PocketBase corriendo, entrá al panel de administración: **http://127.0.0.1:8090/_/** e iniciá sesión con ese usuario.
3. Abrí la colección **`users`**, elegí tu usuario y cambiá el campo `role` a `mid` o `pro`.
4. Volvé a iniciar sesión en la app (o recargá) para que se refleje el nuevo rol.

> El hook `scripts/pocketbase/pb_hooks/users_role.pb.js` restaura el rol original en cualquier actualización hecha sin permisos de superusuario: solo el admin puede cambiar `role`.

---

## 6. Recomendador de software (RAG)

La categoría **Software** responde con un pipeline RAG:

1. Genera un embedding del pedido del usuario con `nomic-embed-text`.
2. Busca los 15 software más similares en **SQLite + sqlite-vec** (`data/software-vectors.db`).
3. Arma un contexto con las fichas encontradas y se lo envía a `phi3`.

La base vectorial viene generada en el repositorio (`data/software-vectors.db`, 124 entradas), así que **no hace falta regenerarla para la demostración**. Si falta, o si querés reconstruirla:

1. Con PocketBase corriendo, cargá el catálogo en la colección `software` usando el scraper (necesita `APIFY_API_TOKEN` en `.env.local`):

   ```bash
   pnpm exec tsx lib/scraper.ts --urls "https://alternativeto.net/software/notion/" --max 130
   ```

2. Generá los embeddings (requiere Ollama corriendo con `nomic-embed-text`):

   ```bash
   pnpm index          # indexa/actualiza
   pnpm index:reset    # borra la base y la reconstruye desde cero
   ```

El índice se guarda en `data/software-vectors.db` y se versiona en el repositorio.

---

## 7. Tests

```bash
pnpm test
```

- Suite: **Vitest**, 25 archivos y 326 pruebas.
- No requiere servicios externos: TMDb, IGDB, PocketBase y Ollama están mockeados.
- `pnpm lint` puede reportar avisos/errores de reglas de `react-hooks` en componentes cliente existentes; no impiden `pnpm build` ni el funcionamiento de la app.

---

## 8. Estructura del proyecto

```
app/
  page.tsx, HomeClient.tsx      Home con las categorías y control de acceso por rol
  peliculas/, series/, videojuegos/, musica/, software/, gym/, settings/, login/, credits/
  api/
    peliculas/, series/, videojuegos/, musica/   búsqueda, detalles, por-genero, random, recomendacion, explicacion
    software/explicacion/                        RAG de software (embeddings + SQLite-vec + phi3)
    cross/recomendacion/                         recomendación cruzada por embeddings
    gym/exercisedb/                              proxy de GIFs (ExerciseDB)
    lists/[type]/                                CRUD de wishlist / blocklist / watched
    auth/                                        usage (límites), profile, verify-captcha
components/
  MediaPage/ MediaCarousel/ MediaDetailModal/   UI compartida de medios
  RecommendationsCarousel/ GenreSelector/ WishlistPanel/ HelpModal/ …
  gym/ settings/ animate-ui/ ui/                tarjetas, modales y ajustes
lib/
  pocketbase.ts                Auth y acceso a PocketBase (singleton en cliente)
  embeddings.js                Embeddings con Ollama
  vector-store.ts, indexer.ts  SQLite-vec y generador del índice RAG
  igdb.ts, scraper.ts          Clientes de videojuegos y de software (Apify)
  gym/                         Engine puro de rutinas (reglas, splits, lesiones, persistencia)
  api-auth.js, use-lists.ts, use-usage.ts, …
  __tests__/                   Pruebas Vitest
scripts/
  pocketbase/                  Migraciones + hooks (+ CHANGELOG/LICENSE de PocketBase; el binario no se versiona)
  gym/                         Build del catálogo de ejercicios (vendoreado)
  measure-tokens.mjs
data/
  software-vectors.db          Índice vectorial del recomendador de software
public/                        Logo, fuentes, sonidos y capturas de ayuda
proxy.ts                       Middleware de Next 16 (protege /api/auth/usage)
next.config.ts                 Proxy /pb → PocketBase y orígenes de desarrollo permitidos
```

**Arquitectura en una línea:** el frontend (Next.js App Router) consume rutas API propias; éstas orquestan TMDb, IGDB, Deezer y Ollama (local), con PocketBase para usuarios y listas y SQLite-vec para el RAG de software. Las explicaciones se transmiten por streaming (SSE/`text/plain`) a medida que el modelo las genera.

---

## 9. Capturas

Video demo completo en YouTube: [youtu.be/WG7M205goEI](https://youtu.be/WG7M205goEI)

<p align="center">
  <a href="https://youtu.be/WG7M205goEI">
    <img src="https://i.ytimg.com/vi/WG7M205goEI/hqdefault.jpg" width="720" alt="Video demo de Reco-Mendy en YouTube">
  </a>
</p>

<p align="center">
  <img src="public/screenshots/1.png" width="720" alt="Inicio de Reco-Mendy con las categorías disponibles">
</p>

<p align="center">
  <img src="public/screenshots/1_2.png" width="320" alt="Inicio de Reco-Mendy en vista móvil">
</p>

<p align="center">
  <img src="public/screenshots/2.png" width="720" alt="Buscador de películas por título">
</p>

<p align="center">
  <img src="public/screenshots/3.png" width="720" alt="Resultado de búsqueda de película con botón Ver similares">
</p>

<p align="center">
  <img src="public/screenshots/4.png" width="340" alt="Detalle de película con sinopsis, reparto, capturas y dónde verla">
</p>

<p align="center">
  <img src="public/screenshots/5.png" width="720" alt="Carrusel de recomendaciones de películas con motivo y similitud">
</p>

<p align="center">
  <img src="public/screenshots/5_2.png" width="720" alt="Explicación generada por el LLM sobre por qué se recomendó una película">
</p>

<p align="center">
  <img src="public/screenshots/6.png" width="300" alt="Recomendación cruzada exclusiva PRO de serie similar">
</p>

<p align="center">
  <img src="public/screenshots/7.png" width="720" alt="Búsqueda de Star Wars con recomendaciones y serie similar">
</p>

<p align="center">
  <img src="public/screenshots/8.png" width="720" alt="Perfil de usuario y suscripción">
</p>

<p align="center">
  <img src="public/screenshots/9.png" width="720" alt="Estadísticas de juegos ya jugados y géneros más vistos">
</p>

<p align="center">
  <img src="public/screenshots/9_2.png" width="720" alt="Listas del usuario con productos puntuados">
</p>

<p align="center">
  <img src="public/screenshots/10.png" width="720" alt="Recomendador de software con respuesta generada por el LLM">
</p>

---

## 10. Solución de problemas

| Problema | Causa / solución |
|----------|------------------|
| `pnpm install` falla con un mensaje de `only-allow` | Estás usando npm/yarn. Usá `pnpm install` (o instalá pnpm con `corepack enable`) |
| El login dice "Captcha inválido" | Revisá `NEXT_PUBLIC_TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`; en local usá las claves de prueba de `.env.example` |
| Películas/series devuelven error | Falta o es inválida `TMDB_API_KEY`; reiniciá `pnpm dev` después de editar `.env.local` |
| Videojuegos devuelven error | Faltan `IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET` |
| Las explicaciones no aparecen o tardan | Ollama debe estar corriendo en `http://localhost:11434` con `phi3` y `nomic-embed-text` (`ollama list`). En CPU pueden tardar unos segundos |
| Error en Software / RAG | Verificá que exista `data/software-vectors.db` y que Ollama tenga `nomic-embed-text`; si el archivo se perdió, regeneralo con `pnpm index:reset` |
| Puerto 8090 ocupado | Cerrá otro PocketBase que esté corriendo; el admin queda en `http://127.0.0.1:8090/_/` |
| PocketBase arranca vacío | Las migraciones se aplican solas al iniciar contra `scripts/pocketbase/pb_data/`; si borraste esa carpeta, se crea de cero (los usuarios y listas anteriores se pierden) |
| Gimnasio sin GIFs | Puede faltar `EXERCISEDB_API_KEY`; el modal cae a modo solo instrucciones (comportamiento esperado) |
| `pnpm tunnel` no responde | Requiere `ngrok.exe` en la raíz y tu propia URL de ngrok (pasala con `--url` o configurá `NEXT_PUBLIC_BASE_URL` con la URL del túnel) |

---

## 11. Créditos y atribuciones

Datos de películas y series provistos por **TMDb**; datos de videojuegos por **IGDB**; metadatos y previews de música por **Deezer**; GIFs de ejercicios por **ExerciseDB**; captcha por **Cloudflare Turnstile**. El catálogo de ejercicios proviene de **free-exercise-db** (dominio público). Las atribuciones también se muestran en la interfaz.
