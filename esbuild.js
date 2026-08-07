'use strict';

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

const extBase = {
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['vscode'],
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
};

const webBase = {
  entryPoints: ['src/webview/app.ts'],
  outfile: 'dist/webview/app.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  sourcemap: !production,
  minify: production,
  logLevel: 'info',
};

function copyAssets() {
  fs.mkdirSync(path.join(__dirname, 'dist', 'webview'), { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, 'src', 'webview', 'styles.css'),
    path.join(__dirname, 'dist', 'webview', 'styles.css')
  );
  fs.copyFileSync(
    path.join(__dirname, 'media', 'icon.svg'),
    path.join(__dirname, 'dist', 'webview', 'icon.svg')
  );
}

async function main() {
  copyAssets();
  if (watch) {
    const extCtx = await esbuild.context(extBase);
    const webCtx = await esbuild.context(webBase);
    await Promise.all([extCtx.watch(), webCtx.watch()]);
    console.log('[watch] building...');
  } else {
    await esbuild.build(extBase);
    await esbuild.build(webBase);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
