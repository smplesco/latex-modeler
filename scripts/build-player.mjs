// Builds public/player/{player,embed,render}.js (see vite.player.config.ts), one vite run per script.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
rmSync('public/player', { recursive: true, force: true });
for (const entry of ['player', 'embed', 'render']) {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.player.config.ts', '--logLevel', 'warn'], { stdio: 'inherit', env: { ...process.env, LM_ENTRY: entry } });
}
console.log('player: built player.js, embed.js and render.js in public/player/');
