import { useState, useEffect } from 'react';

const INITIAL_SINCE_ISO = '2026-11-30T16:15:00Z';
const GITHUB_COMMITS_ENDPOINT =
  'https://api.github.com/repos/JyMMerk2/workspace-production-control/commits';

const VERSION_STORAGE_KEY = 'boombah_dynamic_version_v4_6';
const CHECKPOINT_STORAGE_KEY = 'boombah_version_checkpoint_v2';
const GLOBAL_APP_VERSION_KEY = 'boombah_global_app_version';

const BASE_MAJOR = 4;
const BASE_MINOR = 2;
const BASE_PATCH = 0;
const FLOOR_VERSION = 'v4.6.0';

interface VersionCheckpoint {
  minor: number;
  patch: number;
  lastSha: string;
  lastDate: string;
}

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

// Detecta automáticamente si el commit crea una vista/módulo/funcionalidad nueva
function isMinorFeatureCommit(commitMsg: string): boolean {
  const trimmed = commitMsg.trim();
  const msg = trimmed.toLowerCase();

  // 1. Prefijos explícitos tipo Conventional Commits o en español
  if (
    msg.startsWith('feat:') ||
    msg.startsWith('feat(') ||
    msg.startsWith('feature:') ||
    msg.startsWith('nuevo:') ||
    msg.startsWith('nueva:') ||
    msg.startsWith('module:') ||
    msg.startsWith('modulo:') ||
    msg.startsWith('módulo:')
  ) {
    return true;
  }

  // 2. Mensajes automáticos de GitHub Web al crear nuevas vistas, utilidades o componentes
  if (/^create\s+.*(view|panel|modal|tracker|service)\.(tsx|ts)$/i.test(trimmed)) {
    return true;
  }

  // 3. Palabras clave de nuevos módulos, secciones o tableros operativos
  const minorKeywords = [
    'nuevo modulo',
    'nuevo módulo',
    'nueva vista',
    'nueva seccion',
    'nueva sección',
    'vista nativa',
    'módulo nativo',
    'modulo nativo',
    'kpi',
    'presencia en vivo',
    'modo digitacion',
    'modo digitación',
    'modo cuadre',
  ];

  return minorKeywords.some((kw) => msg.includes(kw));
}

function extractNextPageUrl(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/i);
  return match ? match[1] : null;
}

async function fetchAllCommitsUnbounded(sinceIso: string): Promise<any[] | null> {
  const allCommits: any[] = [];
  let nextUrl: string | null =
    `${GITHUB_COMMITS_ENDPOINT}?since=${encodeURIComponent(sinceIso)}&per_page=100`;

  while (nextUrl) {
    const res = await fetch(nextUrl, {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!res.ok) {
      return allCommits.length === 0 ? null : allCommits;
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    allCommits.push(...batch);
    nextUrl = extractNextPageUrl(res.headers.get('Link'));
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
        let checkpoint: VersionCheckpoint | null = null;
        try {
          const rawCp = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
          if (rawCp) {
            const parsed = JSON.parse(rawCp);
            if (
              parsed &&
              typeof parsed.minor === 'number' &&
              typeof parsed.patch === 'number' &&
              typeof parsed.lastDate === 'string'
            ) {
              checkpoint = parsed;
            }
          }
        } catch {
          // Ignorar errores de lectura de checkpoint
        }

        const sinceToQuery = checkpoint ? checkpoint.lastDate : INITIAL_SINCE_ISO;
        const data = await fetchAllCommitsUnbounded(sinceToQuery);
        if (!data || data.length === 0) return;

        // Ordenar del más antiguo al más reciente para calcular los saltos en orden cronológico
        const chronological = [...data].reverse();

        let minor = checkpoint ? checkpoint.minor : BASE_MINOR;
        let patch = checkpoint ? checkpoint.patch : BASE_PATCH;
        let lastSha = checkpoint ? checkpoint.lastSha : '';
        let lastDate = checkpoint ? checkpoint.lastDate : INITIAL_SINCE_ISO;

        for (const entry of chronological) {
          const sha: string = entry?.sha || '';
          if (sha && sha === lastSha) continue;

          const firstLine: string = (entry?.commit?.message || '').split('\n')[0].trim();
          if (!firstLine) continue;

          if (isMinorFeatureCommit(firstLine)) {
            minor += 1;
            patch = 0;
          } else {
            patch += 1;
          }

          if (sha) lastSha = sha;
          const commitDate = entry?.commit?.committer?.date || entry?.commit?.author?.date;
          if (commitDate) lastDate = commitDate;
        }

        const computed = `v${BASE_MAJOR}.${minor}.${patch}`;

        try {
          localStorage.setItem(
            CHECKPOINT_STORAGE_KEY,
            JSON.stringify({ minor, patch, lastSha, lastDate })
          );
        } catch {
          // Ignorar si excede cuota
        }

        if (isMounted) {
          setVersion((prev) => {
            let globalVer: string | null = null;
            try {
              globalVer = localStorage.getItem(GLOBAL_APP_VERSION_KEY);
            } catch {}
            const nextBest = pickHighestVersion(prev, computed, globalVer);
            try {
              localStorage.setItem(VERSION_STORAGE_KEY, nextBest);
            } catch {
              // Ignorar si excede cuota
            }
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
