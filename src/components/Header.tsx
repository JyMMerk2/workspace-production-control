import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  ChevronUp,
  RefreshCw,
  LogOut,
  Sun,
  Moon,
  Package,
  Box,
  Shirt,
  Palette as PaletteIcon,
  X,
  Check,
  Zap,
  Briefcase,
  ArrowUpCircle,
  Share2,
  Mail,
  Copy,
  Database,
  Camera,
  Upload,
  UserCheck,
  Sparkles,
  Phone,
  MessageSquare,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Radio,
} from 'lucide-react';
import { THEME_OPTIONS } from '../data/themesData';
import { ThemeType } from '../types';
import { useAppVersion } from '../hooks/useAppVersion';
import { useUpdateChecker } from '../hooks/useUpdateChecker';
import { supabase } from '../data/supabaseClient';
import {
  normalizeProdUser,
  getProdUserFullName,
  getStoredUserProfile,
  USER_PROFILES_LOCAL_CACHE,
  PROD_PRESENCE_LOCAL_CACHE,
  PROD_INACTIVITY_THRESHOLD_MS,
  ExtendedProductionPresence,
} from '../utils/productionActivityTracker';
import { MASTER_DB_APPS_SCRIPT_URL } from './cuadreF/cuadreFTypes';

export const GLOBAL_USER_AVATARS_DOC_ID = 'boombah_global_user_avatars_v1';

export const PRESET_AVATARS = [
  { id: 'cap', label: 'Gorra Pro', bg: 'from-cyan-500 to-blue-700', emoji: '🧢' },
  { id: 'backpack', label: 'Mochilas', bg: 'from-emerald-500 to-teal-700', emoji: '🎒' },
  { id: 'jersey', label: 'Apparel / FD', bg: 'from-pink-500 to-rose-700', emoji: '👕' },
  { id: 'helmet', label: 'Helmets', bg: 'from-amber-500 to-orange-700', emoji: '⛑️' },
  { id: 'supervisor', label: 'Supervisor', bg: 'from-purple-500 to-indigo-700', emoji: '📋' },
  { id: 'engineer', label: 'Ingeniería', bg: 'from-sky-500 to-cyan-700', emoji: '⚙️' },
  { id: 'warehouse', label: 'Inventario', bg: 'from-lime-500 to-emerald-700', emoji: '📦' },
  { id: 'quality', label: 'Calidad ✅', bg: 'from-teal-400 to-emerald-600', emoji: '🛡️' },
  { id: 'lightning', label: 'Velocidad', bg: 'from-yellow-400 to-amber-600', emoji: '⚡' },
  { id: 'target', label: 'Meta 100%', bg: 'from-red-500 to-rose-700', emoji: '🎯' },
  { id: 'analytics', label: 'KPIs', bg: 'from-indigo-500 to-violet-700', emoji: '📊' },
  { id: 'star', label: 'Líder', bg: 'from-amber-400 to-yellow-600', emoji: '⭐' },
];

export function extractDriveFolderId(rawInput?: string): string {
  const clean = String(rawInput || '').trim();
  if (!clean) return '';
  const folderMatch = clean.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParamMatch = clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];
  return clean;
}

export function renderAvatarContent(
  picture: string | undefined,
  fullName: string,
  sizeClass = 'w-6 h-6 text-[10px]'
) {
  if (picture && picture.startsWith('preset:')) {
    const presetId = picture.replace('preset:', '');
    const preset = PRESET_AVATARS.find((p) => p.id === presetId) || PRESET_AVATARS[0];
    return (
      <span
        className={`${sizeClass} rounded-full bg-gradient-to-br ${preset.bg} border border-white/30 flex items-center justify-center shrink-0 shadow-sm select-none`}
      >
        <span>{preset.emoji}</span>
      </span>
    );
  }

  if (picture) {
    return (
      <img
        src={picture}
        alt={fullName}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover border border-[#00f2fe]/60 shrink-0 shadow-sm`}
      />
    );
  }

  const parts = String(fullName || 'OP')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : parts[0]?.slice(0, 2).toUpperCase() || 'OP';

  return (
    <span
      className={`${sizeClass} rounded-full bg-gradient-to-br from-[#00f2fe]/30 to-[#ff007f]/30 border border-[#00f2fe]/50 text-white font-black flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}

export interface ZoomedUserProfileData {
  fullName: string;
  userId: string;
  picture?: string;
  email?: string;
  phone?: string;
  slackUrl?: string;
  driveFolderId?: string;
  location?: string;
}

interface DriveGalleryImage {
  id: string;
  name: string;
  url: string;
  thumbnailUrl?: string;
  updatedAt?: string;
}

export const UserProfileZoomModal: React.FC<{
  profile: ZoomedUserProfileData | null;
  onClose: () => void;
  onNavigateToLocation?: (moduleName: string, sectionText?: string) => void;
}> = ({ profile, onClose, onNavigateToLocation }) => {
  const [driveImages, setDriveImages] = useState<DriveGalleryImage[]>([]);
  const [loadingGallery, setLoadingGallery] = useState<boolean>(false);
  const [selectedGalleryImg, setSelectedGalleryImg] = useState<DriveGalleryImage | null>(null);
  const [folderInput, setFolderInput] = useState<string>('');
  const [savingFolder, setSavingFolder] = useState<boolean>(false);

  const normUserId = profile ? normalizeProdUser(profile.userId) : '';
  const stored = normUserId ? (getStoredUserProfile(normUserId) as any) : {};

  const resolvedEmail = profile?.email || stored?.email || '';
  const resolvedPhone = profile?.phone || stored?.phone || '';
  const resolvedSlack = profile?.slackUrl || stored?.slackUrl || '';
  const resolvedDriveFolder = extractDriveFolderId(
    profile?.driveFolderId || stored?.driveFolderId || ''
  );

  // Obtener todas las áreas / ventanas activas en vivo de este usuario
  const activeAreas = React.useMemo(() => {
    if (!normUserId) return [];
    const list: { module: string; label: string; isFocused?: boolean }[] = [];
    try {
      const raw = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, ExtendedProductionPresence>;
        const now = Date.now();
        Object.values(parsed).forEach((p) => {
          if (
            p &&
            normalizeProdUser(p.user) === normUserId &&
            now - p.updatedAt <= 35000 &&
            now - (p.lastInteractionAt || p.updatedAt) <= PROD_INACTIVITY_THRESHOLD_MS
          ) {
            const locText =
              p.day === 'INICIO' || p.day === 'EN_LINEA'
                ? p.line || 'En línea'
                : `${p.day} • ${p.line}${p.rowNumber ? ` (Fila #${p.rowNumber})` : ''}`;
            list.push({
              module: String(p.module || 'WORKSPACE'),
              label: locText,
              isFocused: p.isFocused,
            });
          }
        });
      }
    } catch {}
    if (list.length === 0 && profile?.location) {
      list.push({ module: 'WORKSPACE', label: profile.location });
    }
    return list;
  }, [normUserId, profile?.location]);

  const fetchDriveGallery = React.useCallback(async (folderId: string) => {
    const cleanId = extractDriveFolderId(folderId);
    if (!cleanId) {
      setDriveImages([]);
      return;
    }
    setLoadingGallery(true);
    try {
      const url = `${MASTER_DB_APPS_SCRIPT_URL}?action=GET_DRIVE_FOLDER_IMAGES&folderId=${encodeURIComponent(
        cleanId
      )}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.success && Array.isArray(data.images)) {
        setDriveImages(data.images);
      } else {
        setDriveImages([]);
      }
    } catch {
      setDriveImages([]);
    } finally {
      setLoadingGallery(false);
    }
  }, []);

  useEffect(() => {
    if (!profile) return;
    setSelectedGalleryImg(null);
    setFolderInput(resolvedDriveFolder);
    if (resolvedDriveFolder) {
      fetchDriveGallery(resolvedDriveFolder);
    } else {
      setDriveImages([]);
    }
  }, [profile, resolvedDriveFolder, fetchDriveGallery]);

  const handleSaveDriveFolder = async () => {
    if (!normUserId) return;
    const cleanId = extractDriveFolderId(folderInput);
    setSavingFolder(true);
    try {
      const rawProfiles = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
      const localProfiles = rawProfiles ? JSON.parse(rawProfiles) : {};
      localProfiles[normUserId] = {
        ...(localProfiles[normUserId] || {}),
        name: profile?.fullName || getProdUserFullName(normUserId),
        driveFolderId: cleanId,
        updatedAt: Date.now(),
      };
      localStorage.setItem(USER_PROFILES_LOCAL_CACHE, JSON.stringify(localProfiles));

      if (supabase) {
        const { data } = await supabase
          .from('boombah_announcements')
          .select('message')
          .eq('id', GLOBAL_USER_AVATARS_DOC_ID)
          .maybeSingle();

        const cloudMap = data?.message ? JSON.parse(data.message) : {};
        cloudMap[normUserId] = {
          ...(cloudMap[normUserId] || {}),
          driveFolderId: cleanId,
          updatedAt: Date.now(),
        };
        await supabase.from('boombah_announcements').upsert({
          id: GLOBAL_USER_AVATARS_DOC_ID,
          message: JSON.stringify(cloudMap),
          active: true,
          priority: 'AVISO',
          updated_by: normUserId,
          updated_at: new Date().toISOString(),
        });
      }
      window.dispatchEvent(new CustomEvent('boombah_avatars_updated'));
      if (cleanId) await fetchDriveGallery(cleanId);
    } catch {} finally {
      setSavingFolder(false);
    }
  };

  if (!profile) return null;

  const cleanPhoneDigits = resolvedPhone.replace(/[^0-9+]/g, '');
  const slackHref = resolvedSlack
    ? resolvedSlack.startsWith('http')
      ? resolvedSlack
      : `https://slack.com/app_redirect?channel=${encodeURIComponent(resolvedSlack)}`
    : 'https://app.slack.com/client';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md cursor-pointer no-print"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#12161f] border border-[#00f2fe]/50 rounded-3xl p-5 md:p-6 max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-[0_0_50px_rgba(0,242,254,0.3)] cursor-default space-y-4"
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-white/10 pb-2.5 shrink-0">
          <span className="text-[11px] font-black uppercase tracking-wider text-[#00f2fe]">
            Ficha de Colaborador • Boombah Workspace
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/10 hover:bg-rose-500 text-gray-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto custom-scrollbar space-y-4 pr-1">
          {/* Foto ampliada + Nombre */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            {renderAvatarContent(
              profile.picture || stored?.picture,
              profile.fullName,
              'w-32 h-32 text-4xl'
            )}
            <div>
              <h3 className="text-lg font-black uppercase text-white tracking-wide">
                {profile.fullName}
              </h3>
              <span className="text-[11px] font-mono text-gray-400">({normUserId})</span>
            </div>
          </div>

          {/* Información de Contacto Clicable */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {/* Correo */}
            <a
              href={resolvedEmail ? `mailto:${resolvedEmail}` : '#'}
              onClick={(e) => {
                if (!resolvedEmail) e.preventDefault();
              }}
              className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0d1017] hover:bg-[#00f2fe]/15 border border-white/10 hover:border-[#00f2fe]/50 transition-colors"
            >
              <Mail className="w-4 h-4 text-[#00f2fe] shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-black uppercase text-gray-400">Correo</div>
                <div className="text-[11px] font-mono text-white truncate">
                  {resolvedEmail || 'Sin correo'}
                </div>
              </div>
            </a>

            {/* Teléfono */}
            <a
              href={cleanPhoneDigits ? `tel:${cleanPhoneDigits}` : '#'}
              onClick={(e) => {
                if (!cleanPhoneDigits) e.preventDefault();
              }}
              className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0d1017] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-400/50 transition-colors"
            >
              <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-black uppercase text-gray-400">Teléfono</div>
                <div className="text-[11px] font-mono text-white truncate">
                  {resolvedPhone || 'No asignado'}
                </div>
              </div>
            </a>

            {/* Slack */}
            <a
              href={slackHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0d1017] hover:bg-fuchsia-500/15 border border-white/10 hover:border-fuchsia-400/50 transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-fuchsia-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-black uppercase text-gray-400">Slack Directo</div>
                <div className="text-[11px] font-mono text-fuchsia-300 truncate flex items-center gap-1">
                  <span>Abrir Slack</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </div>
              </div>
            </a>
          </div>

          {/* Áreas Activas en Vivo (Clicables para navegar directo) */}
          <div className="bg-[#0d1017] border border-emerald-500/30 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase text-emerald-300 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                Áreas Activas en Vivo ({activeAreas.length})
              </span>
              {onNavigateToLocation && activeAreas.length > 0 && (
                <span className="text-[9px] font-mono text-gray-400">Clic para ir al módulo</span>
              )}
            </div>

            {activeAreas.length > 0 ? (
              <div className="space-y-1.5">
                {activeAreas.map((area, idx) => (
                  <button
                    key={`${area.module}_${idx}`}
                    type="button"
                    onClick={() => {
                      if (onNavigateToLocation) {
                        onNavigateToLocation(area.module, area.label);
                        onClose();
                      }
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#12161f] hover:bg-white/5 border border-white/10 hover:border-[#00f2fe]/50 text-left text-xs transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-[#00f2fe]/15 border border-[#00f2fe]/40 text-[#00f2fe] font-mono text-[10px] font-black shrink-0">
                        {area.module}
                      </span>
                      <span className="font-mono text-amber-300 truncate">{area.label}</span>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#00f2fe] shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-gray-500">Sin ventanas activas en este momento.</p>
            )}
          </div>

          {/* Galería de Imágenes desde Carpeta de Google Drive */}
          <div className="bg-[#0d1017] border border-white/10 rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase text-amber-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                Galería de Imágenes (Carpeta Google Drive)
              </span>
              {resolvedDriveFolder && (
                <a
                  href={`https://drive.google.com/drive/folders/${resolvedDriveFolder}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-mono text-[#00f2fe] hover:underline inline-flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" /> Abrir Carpeta Drive
                </a>
              )}
            </div>

            {/* Configurar / Cambiar carpeta de Drive */}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="Pega el enlace o ID de carpeta de Google Drive..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#12161f] border border-white/15 text-[11px] font-mono text-white outline-none focus:border-[#00f2fe]"
              />
              <button
                type="button"
                disabled={savingFolder}
                onClick={handleSaveDriveFolder}
                className="px-3 py-1.5 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-[11px] cursor-pointer disabled:opacity-50"
              >
                {savingFolder ? '...' : 'Vincular'}
              </button>
            </div>

            {loadingGallery ? (
              <div className="py-6 text-center text-[11px] text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#00f2fe]" />
                <span>Cargando fotos desde Google Drive...</span>
              </div>
            ) : driveImages.length > 0 ? (
              <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                {driveImages.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setSelectedGalleryImg(img)}
                    title={img.name}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-white/15 hover:border-[#00f2fe] bg-black/40 cursor-pointer"
                  >
                    <img
                      src={img.thumbnailUrl || img.url}
                      alt={img.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] text-white px-1.5 py-0.5 truncate">
                      {img.name}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-gray-500 text-center py-3">
                {resolvedDriveFolder
                  ? 'Aún no hay imágenes en esta carpeta de Drive. Cada imagen que subas a esa carpeta aparecerá aquí.'
                  : 'Vincula una carpeta de Google Drive arriba para mostrar aquí automáticamente todas las fotos que se agreguen.'}
              </p>
            )}
          </div>
        </div>

        {/* Visor ampliado de imagen seleccionada de la galería Drive */}
        {selectedGalleryImg && (
          <div
            onClick={() => setSelectedGalleryImg(null)}
            className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md cursor-pointer"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#12161f] border border-[#00f2fe] rounded-2xl p-4 max-w-2xl w-full space-y-3 cursor-default"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white truncate">
                  {selectedGalleryImg.name}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedGalleryImg(null)}
                  className="p-1 rounded-lg bg-white/10 hover:bg-rose-500 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={selectedGalleryImg.url}
                alt={selectedGalleryImg.name}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto mx-auto rounded-xl object-contain"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const size = 140;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(ev.target?.result || ''));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = String(ev.target?.result || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export interface HeaderMetrics {
  totalOrdenesDia?: number;
  capturadoOrdenesDia?: number;
  restaOrdenesDia?: number;
  pctContenedor?: number;
  ordenesMochilas?: number;
  ordenesApparel?: number;
}

interface HeaderProps {
  currentTitle: string;
  sidebarOpen: boolean;
  headerVisible: boolean;
  onToggleSidebar: () => void;
  onToggleHeader: () => void;
  onRefreshDashboard?: () => void;
  isRefreshing?: boolean;
  lastSyncTime?: string;
  isLiveConnection?: boolean;
  onLogout: () => void;
  authenticatedUser: string;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  currentTheme?: ThemeType;
  onSelectTheme?: (theme: ThemeType) => void;
  metrics?: HeaderMetrics;
  onOpenMasterDbUpload?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTitle,
  sidebarOpen,
  headerVisible,
  onToggleSidebar,
  onToggleHeader,
  onRefreshDashboard,
  isRefreshing,
  lastSyncTime,
  isLiveConnection,
  onLogout,
  authenticatedUser,
  darkMode = true,
  onToggleTheme,
  currentTheme = 'neon-cyber',
  onSelectTheme,
  metrics = {},
  onOpenMasterDbUpload,
}) => {
  const liveAppVersion = useAppVersion();
  const [loadedAppVersion, setLoadedAppVersion] = useState<string>(() => liveAppVersion || '');
  const { updateAvailable, applyUpdate } = useUpdateChecker();
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'neon' | 'corporate'>('neon');

  // Estado del Avatar y Datos de Contacto Global del Usuario
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [userAvatar, setUserAvatar] = useState<string>(() => {
    try {
      const norm = normalizeProdUser(authenticatedUser);
      const rawProfiles = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
      if (rawProfiles) {
        const parsed = JSON.parse(rawProfiles);
        if (parsed?.[norm]?.picture) return parsed[norm].picture;
      }
      return (
        sessionStorage.getItem('authenticated_picture') ||
        localStorage.getItem('authenticated_picture') ||
        ''
      );
    } catch {
      return '';
    }
  });
  const [userPhone, setUserPhone] = useState<string>(() => {
    const norm = normalizeProdUser(authenticatedUser);
    return (getStoredUserProfile(norm) as any)?.phone || '';
  });
  const [userSlackUrl, setUserSlackUrl] = useState<string>(() => {
    const norm = normalizeProdUser(authenticatedUser);
    return (getStoredUserProfile(norm) as any)?.slackUrl || '';
  });
  const [userDriveFolder, setUserDriveFolder] = useState<string>(() => {
    const norm = normalizeProdUser(authenticatedUser);
    return (getStoredUserProfile(norm) as any)?.driveFolderId || '';
  });
  const [googleOriginalAvatar, setGoogleOriginalAvatar] = useState<string>(() => {
    return (
      sessionStorage.getItem('authenticated_google_picture') ||
      localStorage.getItem('authenticated_google_picture') ||
      sessionStorage.getItem('authenticated_picture') ||
      localStorage.getItem('authenticated_picture') ||
      ''
    );
  });

  // Cargar y sincronizar avatares y contactos desde Supabase al iniciar
  useEffect(() => {
    const norm = normalizeProdUser(authenticatedUser);
    const syncAvatarsFromCloud = async () => {
      try {
        const { data: authData } = await supabase.auth.getSession();
        const gPic =
          authData?.session?.user?.user_metadata?.avatar_url ||
          authData?.session?.user?.user_metadata?.picture ||
          '';
        if (gPic) {
          setGoogleOriginalAvatar(gPic);
          try {
            localStorage.setItem('authenticated_google_picture', gPic);
          } catch {}
        }

        const { data } = await supabase
          .from('boombah_announcements')
          .select('message')
          .eq('id', GLOBAL_USER_AVATARS_DOC_ID)
          .maybeSingle();

        if (data?.message) {
          const cloudMap = JSON.parse(data.message) as Record<
            string,
            {
              picture?: string;
              email?: string;
              phone?: string;
              slackUrl?: string;
              driveFolderId?: string;
            }
          >;
          const rawProfiles = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
          const localProfiles = rawProfiles ? JSON.parse(rawProfiles) : {};

          Object.entries(cloudMap).forEach(([uid, info]) => {
            if (info) {
              localProfiles[uid] = {
                ...(localProfiles[uid] || {}),
                name: getProdUserFullName(uid),
                email: info.email || localProfiles[uid]?.email || '',
                picture: info.picture || localProfiles[uid]?.picture || '',
                phone: info.phone || localProfiles[uid]?.phone || '',
                slackUrl: info.slackUrl || localProfiles[uid]?.slackUrl || '',
                driveFolderId: info.driveFolderId || localProfiles[uid]?.driveFolderId || '',
                updatedAt: Date.now(),
              };
            }
          });

          localStorage.setItem(USER_PROFILES_LOCAL_CACHE, JSON.stringify(localProfiles));
          const resolvedMyPic = cloudMap[norm]?.picture || gPic;
          if (resolvedMyPic) {
            setUserAvatar(resolvedMyPic);
            sessionStorage.setItem('authenticated_picture', resolvedMyPic);
            localStorage.setItem('authenticated_picture', resolvedMyPic);
          }
          if (cloudMap[norm]?.phone) setUserPhone(cloudMap[norm].phone!);
          if (cloudMap[norm]?.slackUrl) setUserSlackUrl(cloudMap[norm].slackUrl!);
          if (cloudMap[norm]?.driveFolderId) setUserDriveFolder(cloudMap[norm].driveFolderId!);
          window.dispatchEvent(new CustomEvent('boombah_avatars_updated'));
        } else if (gPic && !userAvatar) {
          setUserAvatar(gPic);
        }
      } catch {}
    };

    syncAvatarsFromCloud();
  }, [authenticatedUser]);

  const handleSaveUserProfile = async (
    nextPicture: string,
    overrideContact?: { phone?: string; slackUrl?: string; driveFolderId?: string }
  ) => {
    const norm = normalizeProdUser(authenticatedUser);
    const fullName = getProdUserFullName(norm);
    const email =
      sessionStorage.getItem('authenticated_email') ||
      localStorage.getItem('authenticated_email') ||
      '';
    const nextPhone = overrideContact?.phone !== undefined ? overrideContact.phone : userPhone;
    const nextSlack =
      overrideContact?.slackUrl !== undefined ? overrideContact.slackUrl : userSlackUrl;
    const nextDrive = extractDriveFolderId(
      overrideContact?.driveFolderId !== undefined
        ? overrideContact.driveFolderId
        : userDriveFolder
    );

    setSavingAvatar(true);
    setUserAvatar(nextPicture);

    try {
      sessionStorage.setItem('authenticated_picture', nextPicture);
      localStorage.setItem('authenticated_picture', nextPicture);

      const rawProfiles = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
      const localProfiles = rawProfiles ? JSON.parse(rawProfiles) : {};
      localProfiles[norm] = {
        ...(localProfiles[norm] || {}),
        name: fullName,
        email,
        picture: nextPicture,
        phone: nextPhone,
        slackUrl: nextSlack,
        driveFolderId: nextDrive,
        updatedAt: Date.now(),
      };
      localStorage.setItem(USER_PROFILES_LOCAL_CACHE, JSON.stringify(localProfiles));

      const { data } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', GLOBAL_USER_AVATARS_DOC_ID)
        .maybeSingle();

      const cloudMap = data?.message ? JSON.parse(data.message) : {};
      cloudMap[norm] = {
        ...(cloudMap[norm] || {}),
        picture: nextPicture,
        email,
        fullName,
        phone: nextPhone,
        slackUrl: nextSlack,
        driveFolderId: nextDrive,
        updatedAt: Date.now(),
      };

      await supabase.from('boombah_announcements').upsert({
        id: GLOBAL_USER_AVATARS_DOC_ID,
        message: JSON.stringify(cloudMap),
        active: true,
        priority: 'AVISO',
        updated_by: norm,
        updated_at: new Date().toISOString(),
      });

      window.dispatchEvent(new CustomEvent('boombah_avatars_updated'));
    } catch {} finally {
      setSavingAvatar(false);
    }
  };

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      if (compressed) {
        await handleSaveUserProfile(compressed);
      }
    } catch {}
    e.target.value = '';
  };

  // Congelar la versión con la que cargó esta pestaña hasta que el usuario reinicie o pulse Ctrl+F5
  useEffect(() => {
    if (!loadedAppVersion && liveAppVersion && liveAppVersion !== 'v...') {
      setLoadedAppVersion(liveAppVersion);
    }
  }, [liveAppVersion, loadedAppVersion]);

  const appVersion = loadedAppVersion || liveAppVersion;
  const targetVersionLabel =
    liveAppVersion && liveAppVersion !== 'v...' && liveAppVersion !== appVersion
      ? liveAppVersion
      : '';

  // Estado para el menú desplegable de Compartir / Enviar por Correo
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);

  const appShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://workspace-production-control-rho.vercel.app/';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setIsShareMenuOpen(false);
      }
    };
    if (isShareMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isShareMenuOpen]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(appShareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = appShareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setLinkCopied(true);
    setTimeout(() => {
      setLinkCopied(false);
      setIsShareMenuOpen(false);
    }, 1500);
  };

  const handleSendEmail = () => {
    const subject = encodeURIComponent('Acceso a Boombah Workspace - Control de Producción');
    const body = encodeURIComponent(
      `Hola,\n\nTe comparto el enlace de acceso en vivo al panel de Control de Producción Boombah Workspace:\n\n${appShareUrl}\n\nSaludos,\n${authenticatedUser}`
    );
    window.open(`mailto:?subject=${subject}&body=${body}`, '_self');
    setIsShareMenuOpen(false);
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Boombah Workspace - Control de Producción',
          text: 'Accede al panel en vivo de Control de Producción Boombah Workspace:',
          url: appShareUrl,
        });
        setIsShareMenuOpen(false);
      } catch {
        // Usuario canceló
      }
    } else {
      await handleCopyLink();
    }
  };

  if (!headerVisible) {
    return (
      <button
        id="restore-header-btn"
        onClick={onToggleHeader}
        className="fixed top-3 right-6 z-50 flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#12161f] border border-[#00f2fe]/60 text-[#00f2fe] text-xs font-bold shadow-[0_0_15px_rgba(0,242,254,0.4)] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all cursor-pointer"
      >
        <span>▼ Mostrar Barra</span>
      </button>
    );
  }

  // EXTRACCIÓN DINÁMICA SIN HARDCODING
  const total = metrics.totalOrdenesDia ?? 0;
  const capturado = metrics.capturadoOrdenesDia ?? 0;
  const resta = metrics.restaOrdenesDia ?? (total - capturado);
  const pct = metrics.pctContenedor ?? 0;
  const mochilas = metrics.ordenesMochilas ?? 0;
  const apparel = metrics.ordenesApparel ?? 0;

  const handleLogoutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onLogout) {
      onLogout();
    }
  };

  // Filtrado de temas por categoría
  const corporateThemeIds = ['netsuite-erp', 'sap-fiori', 'salesforce-lightning', 'ms-dynamics', 'light-corporate'];
  
  const filteredThemes = THEME_OPTIONS.filter((theme) => {
    if (activeTab === 'corporate') {
      return corporateThemeIds.includes(theme.id);
    }
    return !corporateThemeIds.includes(theme.id);
  });

  return (
    <>
      <header className="fixed top-0 left-0 right-0 h-16 bg-[#12161f] border-b border-[#00f2fe]/20 shadow-[0_4px_20px_rgba(0,0,0,0.6)] flex items-center justify-between px-3 lg:px-5 z-50 transition-transform duration-300 no-print">
        {/* Controles esquinales y Marca */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={onToggleSidebar}
            className="flex items-center justify-center p-1.5 px-2 rounded-md border border-[#00f2fe]/40 text-[#00f2fe] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all shadow-[0_0_8px_rgba(0,242,254,0.25)] text-sm font-bold cursor-pointer"
            title={sidebarOpen ? 'Colapsar menú lateral' : 'Expandir menú lateral'}
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            onClick={onToggleHeader}
            className="flex items-center gap-1 px-2 py-1 rounded-md border border-[#00f2fe]/40 text-[#00f2fe] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all shadow-[0_0_8px_rgba(0,242,254,0.25)] text-xs font-bold cursor-pointer"
            title="Ocultar barra superior"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Header</span>
          </button>

          {/* Badge Boombah + Versión Fija de Sesión */}
          <div className="flex items-center gap-2 pl-1">
            <div className="relative flex items-center justify-center w-7 h-7 rounded-lg bg-gradient-to-br from-[#00f2fe]/20 to-[#ff007f]/20 border border-[#00f2fe]/50 shadow-[0_0_12px_rgba(0,242,254,0.3)]">
              <span className="text-xs font-black italic tracking-tighter text-[#00f2fe]">B</span>
            </div>
            <div className="hidden 2xl:flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-black tracking-widest text-[#00f2fe] uppercase leading-tight">
                  BOOMBAH
                </span>
                <span
                  title="Versión activa en esta pestaña (actualiza con Update • Reiniciar o Ctrl+F5)"
                  className="text-[9px] font-mono font-black px-1.5 py-0.2 rounded bg-[#00f2fe]/15 text-[#00f2fe] border border-[#00f2fe]/35"
                >
                  {appVersion}
                </span>
              </div>
              <span className="text-[8px] font-bold tracking-wider text-[#8f9ba8] uppercase">
                PRODUCTION CONTROL
              </span>
            </div>
            <span
              title="Versión activa en esta pestaña (actualiza con Update • Reiniciar o Ctrl+F5)"
              className="2xl:hidden text-[9px] font-mono font-black px-1.5 py-0.5 rounded bg-[#00f2fe]/15 text-[#00f2fe] border border-[#00f2fe]/35"
            >
              {appVersion}
            </span>
          </div>
        </div>

        {/* METRICOS GLOBALES DINÁMICOS PERMANENTES */}
        <div className="flex items-center gap-3 bg-[#0d1017] border border-white/10 px-3 py-1 rounded-xl shadow-inner">
          {/* 1. Órdenes del día */}
          <div className="flex items-center gap-1.5 border-r border-white/10 pr-3">
            <Package className="w-3.5 h-3.5 text-[#39ff14] shrink-0" />
            <div className="text-[10px] md:text-[11px] font-bold whitespace-nowrap">
              <span className="text-gray-400">Ordenes del día: </span>
              <span className="text-[#39ff14] font-black">{total}</span>
              <span className="text-gray-600 mx-1">/</span>
              <span className="text-gray-400">CAPTURADO: </span>
              <span className="text-[#39ff14] font-black">{capturado}</span>
              <span className="text-gray-600 mx-1">/</span>
              <span className="text-gray-400">RESTA: </span>
              <span className="text-red-400 font-black">{resta}</span>
            </div>
          </div>

          {/* 2. Porcentaje Acumulado Total del Contenedor */}
          <div className="hidden md:flex items-center gap-2 border-r border-white/10 pr-3">
            <div className="space-y-0.5">
              <div className="flex justify-between items-center text-[9px] font-bold gap-2">
                <span className="text-amber-400 uppercase tracking-wide">Acumulado Contenedor</span>
                <span className="text-amber-400 font-black">
                  {typeof pct === 'number' ? (pct > 1 ? pct.toFixed(2) : (pct * 100).toFixed(2)) : pct}%
                </span>
              </div>
              <div className="w-20 bg-[#12161f] h-1.5 rounded-full overflow-hidden border border-amber-500/30">
                <div 
                  className="bg-amber-500 h-full rounded-full transition-all duration-500" 
                  style={{ width: `${Math.min(typeof pct === 'number' ? (pct <= 1 ? pct * 100 : pct) : 0, 100)}%` }} 
                />
              </div>
            </div>
          </div>

          {/* 3. Mochilas Abiertas */}
          <div className="hidden lg:flex items-center gap-1.5 border-r border-white/10 pr-3">
            <Box className="w-3.5 h-3.5 text-[#00f2fe] shrink-0" />
            <span className="text-[10px] font-bold uppercase text-gray-400">Mochilas:</span>
            <span className="text-[11px] font-black text-[#00f2fe] bg-[#00f2fe]/10 px-1.5 py-0.5 rounded border border-[#00f2fe]/30">
              {mochilas}
            </span>
          </div>

          {/* 4. Apparel Abiertas */}
          <div className="hidden lg:flex items-center gap-1.5">
            <Shirt className="w-3.5 h-3.5 text-[#ff007f] shrink-0" />
            <span className="text-[10px] font-bold uppercase text-gray-400">Apparel:</span>
            <span className="text-[11px] font-black text-[#ff007f] bg-[#ff007f]/10 px-1.5 py-0.5 rounded border border-[#ff007f]/30">
              {apparel}
            </span>
          </div>
        </div>

        {/* Controles de la Derecha */}
        <div className="flex items-center gap-2">
          {updateAvailable && (
            <button
              type="button"
              onClick={applyUpdate}
              title={`Subir de ${appVersion} a ${targetVersionLabel || 'la última versión'} y reiniciar en esta misma vista`}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-400 to-[#00f2fe] text-[#0b0e14] text-xs font-black uppercase tracking-wide shadow-[0_0_16px_rgba(0,242,254,0.65)] hover:brightness-110 transition-all cursor-pointer animate-pulse"
            >
              <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {targetVersionLabel
                  ? `Update ${targetVersionLabel} • Reiniciar`
                  : 'Update • Reiniciar'}
              </span>
            </button>
          )}

          {onOpenMasterDbUpload && (
            <button
              type="button"
              onClick={onOpenMasterDbUpload}
              title="Cargar archivo CSV a la Base de Datos Maestra"
              className="p-1.5 rounded-md bg-white/5 border border-white/10 text-gray-400 hover:text-emerald-300 hover:border-emerald-400/40 hover:bg-emerald-500/10 transition-all cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
            </button>
          )}

          <div ref={shareMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsShareMenuOpen((prev) => !prev)}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-400/40 text-emerald-300 hover:bg-emerald-400 hover:text-[#0b0e14] transition-all cursor-pointer shadow-[0_0_8px_rgba(16,185,129,0.2)] text-xs font-bold"
              title="Compartir enlace de la app o enviar por correo"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Compartir</span>
            </button>

            {isShareMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#12161f] border border-[#00f2fe]/40 shadow-[0_10px_30px_rgba(0,0,0,0.85)] p-2 z-50 space-y-1">
                <div className="px-2.5 py-1.5 border-b border-white/10">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#00f2fe]">
                    Compartir Boombah Workspace
                  </div>
                  <div className="text-[10px] font-mono text-gray-400 truncate mt-0.5">
                    {appShareUrl}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-gray-200 hover:bg-[#00f2fe]/15 hover:text-[#00f2fe] transition-colors cursor-pointer text-left"
                >
                  {linkCopied ? (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#00f2fe] shrink-0" />
                  )}
                  <span>{linkCopied ? '¡Enlace copiado!' : 'Copiar enlace directo'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSendEmail}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-gray-200 hover:bg-amber-500/15 hover:text-amber-300 transition-colors cursor-pointer text-left"
                >
                  <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Enviar enlace por correo</span>
                </button>

                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-gray-200 hover:bg-emerald-500/15 hover:text-emerald-300 transition-colors cursor-pointer text-left"
                >
                  <Share2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Compartir por WhatsApp / App...</span>
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => setIsThemeModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#00f2fe]/10 border border-[#00f2fe]/40 text-[#00f2fe] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all cursor-pointer shadow-[0_0_8px_rgba(0,242,254,0.2)] text-xs font-bold"
            title="Elegir Tema de Personalización"
          >
            <PaletteIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Temas</span>
          </button>

          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 border border-white/10 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
              title={darkMode ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
            >
              {darkMode ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-sky-400" />
              )}
            </button>
          )}

          {onRefreshDashboard && (
            <button
              onClick={onRefreshDashboard}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#00f2fe]/10 border border-[#00f2fe]/40 text-[#00f2fe] text-xs font-bold hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all cursor-pointer disabled:opacity-50"
              title="Sincronizar datos con Google Sheets"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">Sincronizar</span>
            </button>
          )}

          <div className="hidden xl:flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#0d1017] border border-white/5 text-[10px] text-[#8f9ba8]">
            <span
              className={`w-2 h-2 rounded-full ${
                isLiveConnection
                  ? 'bg-[#39ff14] shadow-[0_0_8px_#39ff14]'
                  : 'bg-[#ffe600] shadow-[0_0_8px_#ffe600]'
              }`}
            ></span>
            <span>{isLiveConnection ? 'En Vivo' : 'Local Sync'}</span>
          </div>

          {/* Usuario con Avatar Clicable */}
          <div className="flex items-center gap-1.5 pl-1 border-l border-white/10">
            <button
              type="button"
              onClick={() => setIsAvatarModalOpen(true)}
              title="Haz clic para cambiar tu foto, datos de contacto o carpeta de galería"
              className="group flex items-center gap-2 pl-1 pr-2.5 py-0.5 rounded-full bg-white/5 hover:bg-[#00f2fe]/15 border border-white/15 hover:border-[#00f2fe]/50 text-xs text-white/95 transition-all cursor-pointer"
            >
              <div className="relative">
                {renderAvatarContent(userAvatar, authenticatedUser, 'w-6 h-6 text-[10px]')}
                <span className="w-2 h-2 rounded-full bg-[#39ff14] border border-[#12161f] absolute -bottom-0.5 -right-0.5" />
              </div>
              <span className="font-bold uppercase tracking-wide group-hover:text-[#00f2fe] transition-colors">
                {authenticatedUser}
              </span>
              <Camera className="w-3 h-3 text-gray-400 group-hover:text-[#00f2fe] transition-colors" />
            </button>

            <button
              type="button"
              onClick={handleLogoutClick}
              className="p-1.5 rounded text-[#ff007f] hover:bg-[#ff007f]/10 border border-[#ff007f]/30 hover:border-[#ff007f] transition-all cursor-pointer"
              title="Cerrar sesión"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* MODAL SELECTOR DE FOTO / AVATAR + CONTACTO + CARPETA DRIVE */}
      {isAvatarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md no-print">
          <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-md max-h-[88vh] flex flex-col p-5 shadow-[0_0_40px_rgba(0,242,254,0.25)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#00f2fe]" />
                <span className="text-xs font-black uppercase text-[#00f2fe] tracking-wider">
                  Perfil, Avatar & Contacto Global
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsAvatarModalOpen(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto custom-scrollbar space-y-4 pr-1">
              {/* Vista previa actual */}
              <div className="flex items-center gap-3.5 p-3 rounded-xl bg-[#0d1017] border border-white/10">
                {renderAvatarContent(userAvatar, authenticatedUser, 'w-14 h-14 text-lg')}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-black text-white uppercase truncate">
                    {getProdUserFullName(authenticatedUser)}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    {savingAvatar
                      ? 'Sincronizando en toda la app...'
                      : 'Se muestra en toda la app y al abrir tu ficha.'}
                  </div>
                </div>
              </div>

              {/* Subir foto personalizada o usar foto de Google */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs cursor-pointer transition-all shadow-[0_0_15px_rgba(0,242,254,0.25)]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Subir mi Foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileSelected}
                    className="hidden"
                  />
                </label>

                {googleOriginalAvatar && (
                  <button
                    type="button"
                    onClick={() => handleSaveUserProfile(googleOriginalAvatar)}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>Foto Google</span>
                  </button>
                )}

                {userAvatar && (
                  <button
                    type="button"
                    onClick={() => handleSaveUserProfile('')}
                    className="px-3 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-300 font-bold text-xs cursor-pointer"
                  >
                    Iniciales
                  </button>
                )}
              </div>

              {/* Datos de Contacto y Carpeta Drive */}
              <div className="space-y-2.5 bg-[#0d1017] p-3 rounded-xl border border-white/10 text-xs">
                <div className="text-[10px] font-black uppercase text-amber-300">
                  Contacto Directo & Galería Drive
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-400 mb-1">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={userPhone}
                    onChange={(e) => setUserPhone(e.target.value)}
                    placeholder="Ej: +1 809-555-0123"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#12161f] border border-white/15 text-white font-mono outline-none focus:border-[#00f2fe]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-400 mb-1">
                    Enlace o ID de Usuario en Slack
                  </label>
                  <input
                    type="text"
                    value={userSlackUrl}
                    onChange={(e) => setUserSlackUrl(e.target.value)}
                    placeholder="Ej: https://boombah.slack.com/team/U12345"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#12161f] border border-white/15 text-white font-mono outline-none focus:border-[#00f2fe]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-400 mb-1">
                    Carpeta de Google Drive (Galería de Imágenes)
                  </label>
                  <input
                    type="text"
                    value={userDriveFolder}
                    onChange={(e) => setUserDriveFolder(e.target.value)}
                    placeholder="Pega el link de tu carpeta de Drive..."
                    className="w-full px-3 py-1.5 rounded-lg bg-[#12161f] border border-white/15 text-white font-mono outline-none focus:border-[#00f2fe]"
                  />
                </div>
              </div>

              {/* Galería de imágenes de muestra / predeterminadas */}
              <div className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  O elige un avatar de muestra predeterminado:
                </div>
                <div className="grid grid-cols-4 gap-2 max-h-44 overflow-y-auto custom-scrollbar pr-1">
                  {PRESET_AVATARS.map((preset) => {
                    const token = `preset:${preset.id}`;
                    const isSelected = userAvatar === token;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSaveUserProfile(token)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#00f2fe]/20 border-[#00f2fe] shadow-[0_0_12px_rgba(0,242,254,0.3)]'
                            : 'bg-[#0d1017] border-white/10 hover:border-white/30'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-full bg-gradient-to-br ${preset.bg} flex items-center justify-center text-base shadow-sm`}
                        >
                          {preset.emoji}
                        </span>
                        <span className="text-[10px] font-bold text-gray-200 truncate w-full text-center">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await handleSaveUserProfile(userAvatar, {
                    phone: userPhone,
                    slackUrl: userSlackUrl,
                    driveFolderId: userDriveFolder,
                  });
                  setIsAvatarModalOpen(false);
                }}
                className="px-5 py-2 bg-[#00f2fe] text-[#0b0e14] font-black rounded-xl text-xs hover:bg-[#00f2fe]/85 transition-all cursor-pointer"
              >
                Guardar y Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CORREGIDO CON SCROLL PROPIO Y CATEGORÍAS */}
      {isThemeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md no-print">
          <div className="bg-[#12161f] border border-[#00f2fe]/40 rounded-2xl w-full max-w-md p-5 shadow-[0_0_40px_rgba(0,242,254,0.3)] flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
              <span className="text-sm font-black uppercase text-[#00f2fe] flex items-center gap-2 tracking-wider">
                <PaletteIcon className="w-4 h-4" /> Personalización de Tema
              </span>
              <button
                onClick={() => setIsThemeModalOpen(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2 my-3 p-1 bg-[#0d1017] rounded-xl border border-white/10 shrink-0">
              <button
                onClick={() => setActiveTab('neon')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'neon'
                    ? 'bg-[#00f2fe] text-[#0b0e14] shadow-[0_0_10px_rgba(0,242,254,0.4)]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5" /> Dark & Neón
              </button>
              <button
                onClick={() => setActiveTab('corporate')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'corporate'
                    ? 'bg-[#00f2fe] text-[#0b0e14] shadow-[0_0_10px_rgba(0,242,254,0.4)]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" /> ERP Corporativo
              </button>
            </div>

            <div className="space-y-2.5 overflow-y-auto pr-1 my-1 flex-1 custom-scrollbar">
              {filteredThemes.map((theme) => {
                const isSelected = currentTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    onClick={() => {
                      if (onSelectTheme) onSelectTheme(theme.id);
                    }}
                    className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#00f2fe]/20 border-[#00f2fe] shadow-[0_0_15px_rgba(0,242,254,0.3)]'
                        : 'bg-[#0d1017] border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{theme.icon}</span>
                      <div>
                        <h4 className="text-xs font-black text-white uppercase tracking-wide">
                          {theme.name}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.background }}
                            title="Fondo"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.cardBg }}
                            title="Tarjetas"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.primary }}
                            title="Primario"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.secondary }}
                            title="Secundario"
                          />
                        </div>
                      </div>
                    </div>

                    {isSelected && <Check className="w-4 h-4 text-[#00f2fe]" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-white/10 text-right shrink-0">
              <button
                onClick={() => setIsThemeModalOpen(false)}
                className="px-5 py-2 bg-[#00f2fe] text-[#0b0e14] font-black rounded-xl text-xs hover:bg-[#00f2fe]/80 transition-all cursor-pointer shadow-[0_0_10px_rgba(0,242,254,0.4)]"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
