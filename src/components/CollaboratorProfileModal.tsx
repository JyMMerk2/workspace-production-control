import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  X,
  Mail,
  Phone,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Radio,
  AlertCircle,
} from 'lucide-react';
import {
  normalizeProdUser,
  getStoredUserProfile,
  PROD_PRESENCE_LOCAL_CACHE,
  PROD_INACTIVITY_THRESHOLD_MS,
  SHARED_DRIVE_GALLERY_FOLDER_ID,
  ExtendedProductionPresence,
} from '../utils/productionActivityTracker';
import { callMasterDbGAS } from './cuadreF/cuadreFTypes';
import { renderAvatarContent, ZoomedUserProfileData } from './Header';

export const OPEN_COLLABORATOR_PROFILE_EVENT = 'boombah_open_collaborator_profile';

export function openCollaboratorProfile(profile: ZoomedUserProfileData): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(OPEN_COLLABORATOR_PROFILE_EVENT, { detail: profile })
    );
  }
}

interface DriveGalleryImage {
  id: string;
  name: string;
  url: string;
  thumbnailUrl?: string;
  updatedAt?: string;
}

let cachedDriveGalleryImages: DriveGalleryImage[] | null = null;

export const UserProfileZoomModal: React.FC<{
  profile: ZoomedUserProfileData | null;
  onClose: () => void;
  onNavigateToLocation?: (moduleName: string, sectionText?: string) => void;
}> = ({ profile, onClose, onNavigateToLocation }) => {
  const [driveImages, setDriveImages] = useState<DriveGalleryImage[]>(
    () => cachedDriveGalleryImages || []
  );
  const [loadingGallery, setLoadingGallery] = useState<boolean>(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [selectedGalleryImg, setSelectedGalleryImg] = useState<DriveGalleryImage | null>(null);

  const normUserId = profile ? normalizeProdUser(profile.userId) : '';
  const stored = normUserId ? getStoredUserProfile(normUserId) : {};

  const resolvedEmail = profile?.email || stored?.email || '';
  const resolvedPhone = profile?.phone || stored?.phone || '';

  // Solo Juan Mercado (JMERCADO) ve el enlace directo para abrir la carpeta de Drive
  const isViewerJuanMercado = React.useMemo(() => {
    try {
      const currentViewer = normalizeProdUser(
        sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user')
      );
      const currentViewerEmail = String(
        sessionStorage.getItem('authenticated_email') ||
          localStorage.getItem('authenticated_email') ||
          ''
      ).toLowerCase();
      return currentViewer === 'JMERCADO' || currentViewerEmail.includes('juan.mercado');
    } catch {
      return false;
    }
  }, []);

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

  const fetchDriveGallery = React.useCallback(async () => {
    setLoadingGallery(true);
    setGalleryError(null);
    try {
      const data = await callMasterDbGAS({
        action: 'GET_DRIVE_FOLDER_IMAGES',
        folderId: SHARED_DRIVE_GALLERY_FOLDER_ID,
      });
      if (data && data.success && Array.isArray(data.images)) {
        cachedDriveGalleryImages = data.images;
        setDriveImages(data.images);
      } else if (data && data.error) {
        setGalleryError(String(data.error));
      } else {
        setDriveImages([]);
      }
    } catch (err: any) {
      setGalleryError(
        err?.message || 'No se pudo conectar con Google Drive. Verifica la versión del Apps Script.'
      );
    } finally {
      setLoadingGallery(false);
    }
  }, []);

  useEffect(() => {
    if (!profile) return;
    setSelectedGalleryImg(null);
    fetchDriveGallery();
  }, [profile, fetchDriveGallery]);

  if (!profile) return null;

  const cleanPhoneDigits = resolvedPhone.replace(/[^0-9+]/g, '');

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

          {/* Información de Contacto (Correo de inicio de sesión + Teléfono opcional) */}
          <div
            className={`grid grid-cols-1 ${
              cleanPhoneDigits ? 'sm:grid-cols-2' : 'grid-cols-1'
            } gap-2 text-xs`}
          >
            <a
              href={resolvedEmail ? `mailto:${resolvedEmail}` : '#'}
              onClick={(e) => {
                if (!resolvedEmail) e.preventDefault();
              }}
              className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0d1017] hover:bg-[#00f2fe]/15 border border-white/10 hover:border-[#00f2fe]/50 transition-colors"
            >
              <Mail className="w-4 h-4 text-[#00f2fe] shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-black uppercase text-gray-400">Correo</div>
                <div className="text-[11px] font-mono text-white truncate">
                  {resolvedEmail || 'Sin correo'}
                </div>
              </div>
            </a>

            {cleanPhoneDigits && (
              <a
                href={`tel:${cleanPhoneDigits}`}
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0d1017] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-400/50 transition-colors"
              >
                <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[9px] font-black uppercase text-gray-400">Teléfono</div>
                  <div className="text-[11px] font-mono text-white truncate">{resolvedPhone}</div>
                </div>
              </a>
            )}
          </div>

          {/* Áreas Activas en Vivo (Clicables para navegar directo al módulo) */}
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

          {/* Galería de Imágenes (Solo lectura visual para todos; enlace a carpeta Drive solo para Juan Mercado) */}
          <div className="bg-[#0d1017] border border-white/10 rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase text-amber-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                Galería de Imágenes ({driveImages.length})
              </span>

              <div className="flex items-center gap-3">
                {isViewerJuanMercado && (
                  <a
                    href={`https://drive.google.com/drive/folders/${SHARED_DRIVE_GALLERY_FOLDER_ID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] font-mono text-amber-300 hover:underline inline-flex items-center gap-1"
                  >
                    <FolderOpen className="w-3 h-3" /> Abrir Carpeta Drive
                  </a>
                )}

                <button
                  type="button"
                  onClick={fetchDriveGallery}
                  disabled={loadingGallery}
                  className="text-[10px] font-mono text-[#00f2fe] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingGallery ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            {galleryError && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{galleryError}</span>
              </div>
            )}

            {loadingGallery && driveImages.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#00f2fe]" />
                <span>Cargando fotos desde Google Drive...</span>
              </div>
            ) : driveImages.length > 0 ? (
              <div className="grid grid-cols-3 gap-2 max-h-52 overflow-y-auto custom-scrollbar pr-1">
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
              !galleryError && (
                <p className="text-[11px] text-gray-500 text-center py-3">
                  Sin imágenes publicadas en la galería todavía.
                </p>
              )
            )}
          </div>
        </div>

        {/* Visor ampliado de imagen seleccionada de la galería */}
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

// Contenedor global que escucha openCollaboratorProfile(...) desde cualquier vista
export const CollaboratorProfileGlobalHost: React.FC<{
  onNavigateToLocation?: (moduleName: string, sectionText?: string) => void;
}> = ({ onNavigateToLocation }) => {
  const [activeProfile, setActiveProfile] = useState<ZoomedUserProfileData | null>(null);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const customEv = e as CustomEvent<ZoomedUserProfileData>;
      if (customEv.detail) {
        setActiveProfile(customEv.detail);
      }
    };
    window.addEventListener(OPEN_COLLABORATOR_PROFILE_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COLLABORATOR_PROFILE_EVENT, handleOpen);
  }, []);

  return (
    <UserProfileZoomModal
      profile={activeProfile}
      onClose={() => setActiveProfile(null)}
      onNavigateToLocation={onNavigateToLocation}
    />
  );
};
