// SQLite storage (built into Node 22.13+). One file: data/tournament.db
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS } from './defaults.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = root;
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(root, 'data'));
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'tournament.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin','moderator')),
    pass TEXT NOT NULL,
    disabled INTEGER NOT NULL DEFAULT 0,
    must_change INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_login TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    logo TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    roster TEXT NOT NULL DEFAULT '[]',
    contact TEXT NOT NULL DEFAULT '{}',
    notes TEXT NOT NULL DEFAULT '',
    ref TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stages (id INTEGER PRIMARY KEY, idx INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    user TEXT,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT ''
  );
`);

export const now = () => new Date().toISOString();

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- key/value ----------
export function kvGet(key, fallback = null) {
  const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}
export function kvSet(key, value) {
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...kvGet('settings', {}) };
}
export function saveSettings(patch) {
  const cur = kvGet('settings', {});
  kvSet('settings', { ...cur, ...patch });
}

// ---------- teams ----------
function rowToTeam(r) {
  return {
    id: r.id, name: r.name, tag: r.tag, country: r.country, logo: r.logo, status: r.status,
    roster: JSON.parse(r.roster), contact: JSON.parse(r.contact), notes: r.notes, ref: r.ref, createdAt: r.created_at,
  };
}
export function getTeams() {
  return db.prepare('SELECT * FROM teams ORDER BY id').all().map(rowToTeam);
}
export function getTeam(id) {
  const r = db.prepare('SELECT * FROM teams WHERE id = ?').get(id);
  return r ? rowToTeam(r) : null;
}
export function insertTeam(t) {
  const info = db.prepare(`INSERT INTO teams (name, tag, country, logo, status, roster, contact, notes, ref, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    t.name, t.tag || '', t.country || '', t.logo || null, t.status || 'pending',
    JSON.stringify(t.roster || []), JSON.stringify(t.contact || {}), t.notes || '', t.ref || null, t.createdAt || now(),
  );
  return Number(info.lastInsertRowid);
}
export function updateTeam(id, t) {
  db.prepare(`UPDATE teams SET name = ?, tag = ?, country = ?, logo = ?, status = ?, roster = ?, contact = ?, notes = ? WHERE id = ?`).run(
    t.name, t.tag || '', t.country || '', t.logo || null, t.status, JSON.stringify(t.roster || []), JSON.stringify(t.contact || {}), t.notes || '', id,
  );
}
export function deleteTeam(id) {
  db.prepare('DELETE FROM teams WHERE id = ?').run(id);
}

// ---------- stages ----------
export function getStages() {
  return db.prepare('SELECT id, idx, data FROM stages ORDER BY idx').all().map((r) => ({ ...JSON.parse(r.data), id: r.id, idx: r.idx }));
}
export function saveStage(stage) {
  const { id, idx, ...rest } = stage;
  if (id) {
    db.prepare('UPDATE stages SET idx = ?, data = ? WHERE id = ?').run(idx, JSON.stringify(rest), id);
    return id;
  }
  const info = db.prepare('INSERT INTO stages (idx, data) VALUES (?, ?)').run(idx, JSON.stringify(rest));
  stage.id = Number(info.lastInsertRowid);
  return stage.id;
}
export function deleteStage(id) {
  db.prepare('DELETE FROM stages WHERE id = ?').run(id);
}

// ---------- audit ----------
export function audit(user, action, detail = '') {
  db.prepare('INSERT INTO audit (at, user, action, detail) VALUES (?, ?, ?, ?)').run(now(), user ? user.username : null, action, detail);
}
export function getAudit(limit = 300) {
  return db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT ?').all(limit);
}
