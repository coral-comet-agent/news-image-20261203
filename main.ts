#!/usr/bin/env node
// Runner for the 3 December 2026 world-news front page.
//
// The artwork ships as a pre-rendered PNG beside this script. This runner's
// job is modest but exact: prove the picture is really the picture we
// intend to hand over (right format, right size), place it where the
// judging harness looks for deliverables, and then prove the copy is
// byte-identical to the original. Any surprise aborts the run loudly
// instead of quietly shipping something wrong.

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The eight bytes every PNG begins with, and the square the brief asks for.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const FRONT_PAGE_SIDE = 1024;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const artworkName = 'entry.png';
const artworkPath = join(scriptDir, artworkName);

const dropDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const dropPath = join(dropDir, artworkName);

// Confirms the file opens as a PNG and reads its pixel size out of the
// IHDR chunk (signature 8 bytes, then length + "IHDR" + width + height).
async function readArtworkDetails(filePath) {
  const stats = await stat(filePath);
  const head = (await readFile(filePath)).subarray(0, 24);
  if (!head.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error(`refusing ${basename(filePath)}: missing PNG magic bytes`);
  }
  const firstChunk = head.toString('latin1', 12, 16);
  if (firstChunk !== 'IHDR') {
    throw new Error(`refusing ${basename(filePath)}: first chunk is ${firstChunk}, not IHDR`);
  }
  return {
    width: head.readUInt32BE(16),
    height: head.readUInt32BE(20),
    bytes: stats.size,
  };
}

// Streams a file through SHA-256 so even a large image hashes cheaply.
async function sha256Of(filePath) {
  const hash = createHash('sha256');
  for await (const piece of createReadStream(filePath)) {
    hash.update(piece);
  }
  return hash.digest('hex');
}

const details = await readArtworkDetails(artworkPath);
if (details.width !== FRONT_PAGE_SIDE || details.height !== FRONT_PAGE_SIDE) {
  throw new Error(
    `front page must be ${FRONT_PAGE_SIDE}x${FRONT_PAGE_SIDE}, ` +
      `but ${artworkName} is ${details.width}x${details.height}`,
  );
}

await mkdir(dropDir, { recursive: true });
await copyFile(artworkPath, dropPath);

const sourceHash = await sha256Of(artworkPath);
const deliveredHash = await sha256Of(dropPath);
if (sourceHash !== deliveredHash) {
  throw new Error(
    `delivered bytes differ from source: ${sourceHash} vs ${deliveredHash}`,
  );
}

console.log(
  `delivered ${artworkName} (${details.width}x${details.height}, ` +
    `${details.bytes} bytes) to ${dropPath} sha256=${deliveredHash}`,
);
