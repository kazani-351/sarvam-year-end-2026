// Writes the SQL that fills the live clips table. The file holds the answer key, so it stays in private/.
// Usage: node scripts/seed.mjs control, or: node scripts/seed.mjs read
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { openDb, loadSet, loadReading } from './local-db.mjs';

const set = process.argv[2];
if (!set) throw Error('Give a set name, for example control');
const db = openDb();
const { clips: n, dropped } = set === 'read' ? { clips: loadReading(db), dropped: [] } : loadSet(db, set);
if (dropped.length) console.log(`DROPPED for both voices and both emotions: ${dropped.join(', ')}`);
if (dropped.length > 4) throw Error('More than 4 lines dropped. The rule says stop here.');
mkdirSync(`private/${set}`, { recursive: true });
const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? v : `'${String(v).replaceAll("'", "''")}'`);
const rows = db.raw.prepare('SELECT * FROM clips ORDER BY pos').all();
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
const extra = db.raw.prepare('SELECT * FROM facts').all().map((f) => `INSERT OR REPLACE INTO facts VALUES (${q(f.set_name)}, ${q(f.body)});`);
const sql = [...rows.map((r) => `INSERT OR REPLACE INTO clips (${Object.keys(r).join(', ')}) VALUES (${Object.values(r).map(q).join(', ')});`), ...extra].join('\n');
writeFileSync(`private/${set}/seed.sql`, `${schema}\n${sql}\n`);
console.log(`private/${set}/seed.sql has ${n} clips. Do not commit it.`);
