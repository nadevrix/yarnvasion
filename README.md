# YARNVASION

[![Two knitted aliens open a portal under a knitted boy](docs/cover.jpg)](https://nadevrix.itch.io/yarnvasion)

**[Play it free in your browser on itch.io](https://nadevrix.itch.io/yarnvasion)**, on a phone or a computer. Nothing to install.

**[Watch the trailer](https://youtu.be/m3__eA0XgU8)** (one minute).

Knitted aliens from planet Purl have abducted you. Every ten seconds they switch the simulation, and the floor, the danger and the way to survive change with it. The last Humyarn standing goes home.

Portrait, 720 × 1280, touch or keyboard, in the browser.

**[Español abajo](#en-español)**

## How to play

- **Drag** to run and **tap** to jump. On a keyboard: arrows or WASD, and space.
- **Rivals:** you against eleven bots, one survivor. **Endless:** you against the clock.
- **Online** (only when a room server is set up): quick match with real people, or a private room with a code. Bots fill the empty places.

Six tests in random order, harder every three: hot tiles, laser lab, bad ice, last slice, big fan and loose raft.

![The six tests: loose raft, laser lab, bad ice, last slice, hot tiles and big fan](docs/tests.jpg)

## Run it

```
npm install
npm run dev      # http://localhost:5190
npm run build    # dist/, ready to zip for itch.io
```

The game runs on its own. Online play needs the small Cloudflare Worker in `rooms/`: deploy it with `wrangler deploy --config rooms/wrangler.jsonc` and build with `VITE_ROOMS=https://your-worker` in the environment.

## How it works

- `src/sim.js`, `src/stages.js` and `src/rivals.js`: physics, the six tests and the bots. Each test is a pure function of seed, level and time, so everybody online sees the same thing.
- `src/matter.js`: real photographed materials (CC0) projected on simple shapes, with the light and the film look inside the same shader.
- `src/crowd.js`: people and scientists. One draw call for all the bodies, with bones in a small texture, hands that reach and feet that stay put.
- `src/portal.js`, `src/dance.js`, `src/shift.js`: the way in and out, the poses, and what the two scientists do all day.
- `src/online.js`, `src/direct.js` and `rooms/`: rooms. Friends in a private room send their moves straight to each other (WebRTC, introduced by a public STUN server, so they can see each other's IP address). The room keeps the clock and the score, and carries the moves when there is no direct way.
- `art/`: the scripts that model every character, hat and prop in Blender and pack the photos, music and sounds.

## Made with AI

The game was directed and play-tested by nadevrix. The code, the modelling scripts and the texts were written with Claude (Claude Code). There are no AI-generated images, music or voices in the game: photos, music and sounds are CC0 works by the people listed in [`art/CREDITS.md`](art/CREDITS.md).

## Privacy and rights

- The game has no accounts, no ads and no tracking. Your look, your language and your best times are saved only in your own browser.
- No blood and no gore: everybody in it is made of yarn.
- © 2026 nadevrix. You are welcome to read the code; ask before you reuse it, the characters or the name. The photos, music and sounds are CC0 and free for everybody.

## En español

**[Juégalo gratis en itch.io](https://nadevrix.itch.io/yarnvasion)**, en el celular o la computadora, sin instalar nada.

**[Mira el tráiler](https://youtu.be/m3__eA0XgU8)** (un minuto).

Unos aliens de lana del planeta Purl te abdujeron. Cada diez segundos cambian la simulación, y con ella el piso, el peligro y la forma de sobrevivir. El último Humyarn en pie vuelve a casa.

**Arrastra** para correr y **toca** para saltar. En teclado: flechas o WASD, y espacio. El juego se puede poner en español con el botón **ES**.

Para probarlo: `npm install` y `npm run dev`. Fotos, música y sonidos son CC0; los autores están en [`art/CREDITS.md`](art/CREDITS.md). El código, los guiones de modelado y los textos se escribieron con Claude, con la dirección y las pruebas de nadevrix.

El juego no pide cuenta, no tiene anuncios ni rastrea a nadie: tu ropa, el idioma y tus récords se guardan solo en tu navegador. © 2026 nadevrix: el código se puede leer; para reutilizarlo, o usar los personajes o el nombre, hay que pedir permiso.
