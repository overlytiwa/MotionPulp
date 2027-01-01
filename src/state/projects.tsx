import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as SQLite from 'expo-sqlite';
import { Media, Project, addToLibrary, newProject } from '@/core/model';

const db = SQLite.openDatabaseSync('motionpulp.db');
db.execSync('CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL)');
type Store = { projects: Project[]; create: (name?: string, media?: Media[]) => Project; save: (p: Project) => void; find: (id: string) => Project | undefined; remove: (id: string) => void };
const Ctx = createContext<Store | null>(null);
export function ProjectsProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => {
    const rows = db.getAllSync<{ payload: string }>('SELECT payload FROM projects ORDER BY updated_at DESC');
    setProjects(rows.map(row => JSON.parse(row.payload) as Project));
  }, []);
  const store = useMemo<Store>(() => ({
    projects,
    create: (name, media = []) => { const p = addToLibrary(newProject(name), media); db.runSync('INSERT INTO projects VALUES (?, ?, ?)', [p.id, p.updatedAt, JSON.stringify(p)]); setProjects(xs => [p, ...xs]); return p; },
    save: (p) => { const next = { ...p, updatedAt: Date.now() }; db.runSync('INSERT OR REPLACE INTO projects VALUES (?, ?, ?)', [next.id, next.updatedAt, JSON.stringify(next)]); setProjects(xs => [next, ...xs.filter(x => x.id !== next.id)]); },
    find: id => projects.find(p => p.id === id),
    remove: id => { db.runSync('DELETE FROM projects WHERE id = ?', [id]); setProjects(xs => xs.filter(p => p.id !== id)); },
  }), [projects]);
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
export function useProjects() { const x = useContext(Ctx); if (!x) throw Error('ProjectsProvider missing'); return x; }
