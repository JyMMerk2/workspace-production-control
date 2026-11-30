import { useState, useEffect } from 'react';

const GITHUB_COMMITS_SINCE_URL =
  'https://api.github.com/repos/JyMMerk2/workspace-production-control/commits?since=2026-11-30T16:15:00Z&per_page=100';

const VERSION_STORAGE_KEY = 'boombah_dynamic_version_v4_2';
const BASE_MAJOR = 4;
const BASE_MINOR = 2;
const BASE_PATCH = 0;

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

export function useAppVersion(): string {
  const [version, setVersion] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(VERSION_STORAGE_KEY);
      if (saved && saved.startsWith('v4.')) return saved;
    } catch {
      // Ignorar si localStorage no está disponible
    }
    return `v${BASE_MAJOR}.${BASE_MINOR}.${BASE_PATCH}`;
  });

  useEffect(() => {
    let isMounted = true;

    const computeDynamicVersion = async () => {
      try {
        const res = await fetch(GITHUB_COMMITS_SINCE_URL, {
          headers: { Accept: 'application/vnd.github.v3+json' }
        });
        if (!res.ok) return;

        const data = await res.json();
        if (!Array.isArray(data)) return;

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
          setVersion(computed);
          try {
            localStorage.setItem(VERSION_STORAGE_KEY, computed);
          } catch {
            // Ignorar si excede cuota
          }
        }
      } catch {
        // Mantener versión en caché si no hay red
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
