// Biztonsági mentés: soronként egy JSON (fejléc, ízek, majd bejegyzések a képeikkel).
// A soros formátum miatt a visszaállításhoz nem kell az egész fájlt a memóriába tölteni.

import * as db from './db.js';
import { isDayKey } from './dates.js';
import { fromBase64 } from './image.js';

const APP_ID = 'monster-naplo';

async function toBase64(blob) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

export async function createBackup(entries, flavors) {
  const parts = [`${JSON.stringify({ app: APP_ID, version: 1 })}\n`];
  for (const flavor of flavors) parts.push(`${JSON.stringify({ type: 'flavor', flavor })}\n`);
  for (const entry of entries) {
    const [photo, thumb] = await Promise.all([db.getPhoto(entry.id), db.getThumb(entry.id)]);
    if (!photo || !thumb) continue;
    const line = { type: 'entry', entry, photo: await toBase64(photo), thumb: await toBase64(thumb) };
    parts.push(new Blob([JSON.stringify(line), '\n']));
  }
  return new Blob(parts, { type: 'application/json' });
}

async function* readLines(file) {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let pending = [];
  for (;;) {
    const { done, value } = await reader.read();
    const pieces = (done ? decoder.decode() : decoder.decode(value, { stream: true })).split('\n');
    pending.push(pieces.shift());
    for (const piece of pieces) {
      yield pending.join('');
      pending = [piece];
    }
    if (done) break;
  }
  if (pending.join('').trim()) yield pending.join('');
}

/**
 * Visszatölti a mentést a meglévő adatok mellé; nem töröl semmit.
 * Ha egy íz neve már megvan, a visszatöltött bejegyzések a meglévő ízhez kerülnek.
 */
export async function restoreBackup(file, currentFlavors, sameName) {
  const flavors = [...currentFlavors];
  const flavorIds = new Map();
  let restored = 0;
  let header = null;

  for await (const line of readLines(file)) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    if (!header) {
      if (record.app !== APP_ID || record.version !== 1) throw new Error('Ismeretlen fájl');
      header = record;
    } else if (record.type === 'flavor') {
      const { id, name, lastUsed, archived } = record.flavor;
      const existing = flavors.find((f) => sameName(f.name, name));
      flavorIds.set(id, existing?.id ?? id);
      if (!existing) {
        const flavor = { id, name: String(name), lastUsed: Number(lastUsed) || 0, archived: Boolean(archived) };
        await db.saveFlavor(flavor);
        flavors.push(flavor);
      }
    } else if (record.type === 'entry') {
      const { id, day, takenAt, createdAt, flavorId } = record.entry;
      if (typeof id !== 'string' || !isDayKey(day)) throw new Error('Sérült bejegyzés');
      await db.saveEntry(
        { id, day, takenAt: takenAt ?? null, createdAt: Number(createdAt) || 0, flavorId: flavorIds.get(flavorId) ?? null },
        { photo: fromBase64(record.photo), thumb: fromBase64(record.thumb) },
      );
      restored += 1;
    }
  }
  if (!header) throw new Error('Üres fájl');
  return restored;
}
