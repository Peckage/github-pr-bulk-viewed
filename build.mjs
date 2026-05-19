/**
 * build.mjs — esbuild-based build script for github-pr-bulk-viewed
 *
 * Usage:
 *   node build.mjs          # production build
 *   node build.mjs --watch  # watch mode with source maps
 */

import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

const isWatch = process.argv.includes('--watch');

mkdirSync('dist', { recursive: true });

// Copy static assets
copyFileSync('manifest.json', 'dist/manifest.json');

const buildOptions = {
  entryPoints: ['src/content.ts'],
  bundle: true,
  outfile: 'dist/content.js',
  platform: 'browser',
  target: ['firefox91'],
  // Load .css files as plain text strings (for Shadow DOM injection)
  loader: { '.css': 'text' },
  sourcemap: isWatch ? 'inline' : false,
  logLevel: 'info',
};

if (isWatch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log('[PR Bulk Viewed] Watching for changes… (Ctrl+C to stop)');
} else {
  await esbuild.build(buildOptions);
  console.log('[PR Bulk Viewed] Build complete → dist/');
}
