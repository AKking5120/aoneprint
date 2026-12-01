import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';

const config = {
  url: process.env.SHOP_SUPABASE_URL || '',
  key: process.env.SHOP_SUPABASE_PUBLISHABLE_KEY || '',
};
if (config.key.startsWith('sb_secret_')) throw new Error('Use the Supabase publishable key.');
if (config.key.includes('.')) {
  const claims = JSON.parse(Buffer.from(config.key.split('.')[1], 'base64url').toString());
  if (claims.role !== 'anon') throw new Error('Use a publishable key or legacy anon key.');
}
if (process.env.SHOP_ANDROID_CONFIG) writeFileSync('android/browser-config.json', JSON.stringify(config));
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  minify: true,
  outfile: 'dist/app.js',
  format: 'esm',
  define: { SHOP_CONFIG: JSON.stringify(config) },
});
