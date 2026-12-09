import { useState, useEffect } from 'react';

const GITHUB_COMMITS_BASE_URL =
  'https://api.github.com/repos/JyMMerk2/workspace-production-control/commits?since=2026-11-30T16:15:00Z&per_page=100';

const VERSION_STORAGE_KEY = 'boombah_dynamic_version_v4_3';
const GLOBAL_APP_VERSION_KEY = 'boombah_global_app_version';
const BASE_MAJOR = 4;
const BASE_MINOR = 2;
const BASE_PATCH = 0;
const FLOOR_VERSION = 'v4.5.16';

function parseSemver(v: string): [number, number, number] {
  const clean = String(v || '').trim().replace(/^v/i, '');
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(candidate: string, current: string): boolean {
  const [cMaj, cMin, cPat] = parseSemver(candidate);
  const [curMaj, curMin, curPat] = parseSemver(current);
  if (cMaj !== curMaj) return cMaj > curMaj;
  if (cMin !== curMin) return cMin > curMin;
  return cPat > curPat;
}

function pickHighestVersion(...versions: (string | null | undefined)[]): string {
  let best = FLOOR_VERSION;
  for (const v of versions) {
    if (v && /^v\d+\.\d+\.\d+$/i.test(v.trim()) && isNewerVersion(v.trim(), best)) {
      best = v.trim();
    }
  }
  return best;
}

// Detecta automáticamente si el commit crea una vista/módulo nuevo aunque se suba desde GitHub Web
function isMinorFeatureCommit(commitMsg: string): boolean {
  const msg = commitMsg.toLowerCase();

  // 1. Prefijos explícitos
  if (
    msg.startsWith('feat:') ||
    msg.startsWith('feat(') ||
    msg.startsWith('nuevo:') ||
    msg.startsWith('module:') ||
    msg.startsWith('modulo:')
  ) {
    return true;
  }

  // 2. Mensajes automáticos de GitHub Web al crear una nueva vista (*View.tsx)
  if (/^create\s+.*view\.tsx$/i.test(commitMsg.trim())) {
    return true;
  }

  // 3. Palabras clave de nuevos módulos operativos
  if (
    msg.includes('nuevo modulo') ||
    msg.includes('nuevo módulo') ||
    msg.includes('vista nativa') ||
    msg.includes('módulo nativo') ||
    msg.includes('modulo nativo')
  ) {
    return true;
  }

  return false;
}

async function fetchAllCommitsSince(): Promise<any[] | null> {
  const allCommits: any[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await fetch(`${GITHUB_COMMITS_BASE_URL}&page=${page}`, {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!res.ok) {
      return page === 1 ? null : allCommits;
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    allCommits.push(...batch);
    if (batch.length < 100) break;
  }
  return allCommits;
}

export function useAppVersion(): string {
  const [version, setVersion] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(VERSION_STORAGE_KEY);
      const globalVer = localStorage.getItem(GLOBAL_APP_VERSION_KEY);
      return pickHighestVersion(FLOOR_VERSION, saved, globalVer);
    } catch {
      return FLOOR_VERSION;
    }
  });

  useEffect(() => {
    let isMounted = true;

    const computeDynamicVersion = async () => {
      try {
        const data = await fetchAllCommitsSince();
        if (!data || data.length === 0) return;

        // Ordenar del más antiguo al más reciente para calcular los saltos en orden cronológico
        const chronological = [...data].reverse();

        let minor = BASE_MINOR;
        let patch = BASE_PATCH;

        for (const entry of chronological) {
          const firstLine: string = (entry?.commit?.message || '').split('\n')[0].trim();
          if (!firstLine) continue;

          if (isMinorFeatureCommit(firstLine)) {
            minor += 1;
            patch = 0;
          } else {
            patch += 1;
          }
        }

        const computed = `v${BASE_MAJOR}.${minor}.${patch}`;
        if (isMounted) {
          setVersion((prev) => {
            let globalVer: string | null = null;
            try {
              globalVer = localStorage.getItem(GLOBAL_APP_VERSION_KEY);
            } catch {}
            const nextBest = pickHighestVersion(prev, computed, globalVer);
            try {
              localStorage.setItem(VERSION_STORAGE_KEY, nextBest);
            } catch {}
            return nextBest;
          });
        }
      } catch {
        // Mantener versión más alta en caché si no hay red o GitHub aplica rate-limit
      }
    };

    computeDynamicVersion();
    const interval = setInterval(computeDynamicVersion, 5 * 60 * 1000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  return version;
}
