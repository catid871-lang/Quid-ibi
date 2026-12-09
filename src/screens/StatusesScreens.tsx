import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Eye,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Type,
  UploadCloud,
} from 'lucide-react';
import type {
  StatusAudience,
  StatusItem,
  StatusViewVisibility,
  UserProfile,
} from '../types/quidibi';
import { formatShortTime, isStatusActive } from '../utils/quidibiLogic';
import { formatFileSize } from '../utils/mediaValidation';
import { validateAndPrepareStatusMedia } from '../services/statusService';
import { QIAvatar } from '../components/ui/QIAvatar';
import { QIBottomSheet } from '../components/ui/QIBottomSheet';
import { QIButton } from '../components/ui/QIButton';
import { QIEmptyState } from '../components/ui/QIEmptyState';
import { QIModal } from '../components/ui/QIModal';
import { QITextField } from '../components/ui/QITextField';
import { QIUserCard } from '../components/ui/QIUserCard';

export type StatusComposerKind = 'text' | 'photo' | 'video' | null;

export interface StatusMediaDraft {
  file: File;
  prebufferedBytes: ArrayBuffer;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  extension: string;
  kind: 'image' | 'video';
  previewUrl: string;
}

interface StatusesScreensProps {
  statuses: StatusItem[];
  currentUser: UserProfile;
  contactsMap: Map<string, UserProfile>;
  contacts: UserProfile[];
  privacySettings: {
    statusAudience: StatusAudience;
    statusExcludedUserIds: string[];
    statusAllowedUserIds: string[];
    statusViewsVisibility?: StatusViewVisibility;
  };
  reduceMotion: boolean;
  onOpenViewer: (statusIndex: number, filteredStatuses: StatusItem[]) => void;
  onCreateStatus: (payload: {
    kind: 'text' | 'photo' | 'video';
    text: string;
    caption?: string;
    backgroundToken: StatusItem['backgroundToken'];
    audience: StatusAudience;
    excludedUserIds: string[];
    allowedUserIds: string[];
    viewsVisibility?: StatusViewVisibility;
    file?: File | null;
    prebufferedBytes?: ArrayBuffer;
    originalFilename?: string;
  }) => Promise<{ ok: boolean; error?: string } | void> | void;
  viewersTarget: StatusItem | null;
  onCloseViewers: () => void;
  onOpenPrivacyModal: () => void;
  onToggleStatusViewsVisibility?: (
    status: StatusItem,
    nextVisibility: StatusViewVisibility
  ) => Promise<void> | void;
  isUpdatingViewsVisibility?: boolean;
  isPublishing?: boolean;
}

const BG_OPTIONS: { id: StatusItem['backgroundToken']; label: string; classes: string }[] = [
  { id: 'violet', label: 'Violet', classes: 'bg-[#7C4DFF] text-[#F8F6FF]' },
  { id: 'pink', label: 'Rose', classes: 'bg-[#FF4F9A] text-[#1B1530]' },
  { id: 'turquoise', label: 'Turquoise', classes: 'bg-[#2EE6C5] text-[#1B1530]' },
  { id: 'night', label: 'Nuit', classes: 'bg-[#1B1530] text-[#F8F6FF]' },
];

export const StatusesListView: React.FC<StatusesScreensProps> = ({
  statuses,
  currentUser,
  contactsMap,
  privacySettings,
  reduceMotion,
  onOpenViewer,
  onCreateStatus,
  viewersTarget,
  onCloseViewers,
  onOpenPrivacyModal,
  onToggleStatusViewsVisibility,
  isUpdatingViewsVisibility = false,
  isPublishing = false,
}) => {
  const [composerKind, setComposerKind] = useState<StatusComposerKind>(null);
  const [text, setText] = useState('');
  const [bgToken, setBgToken] = useState<StatusItem['backgroundToken']>('violet');
  const [composerViewsVisibility, setComposerViewsVisibility] = useState<StatusViewVisibility>(
    privacySettings.statusViewsVisibility ?? 'private'
  );
  const [selectedMedia, setSelectedMedia] = useState<StatusMediaDraft | null>(null);
  const [isPreparingMedia, setIsPreparingMedia] = useState(false);
  const [previewRenderFailed, setPreviewRenderFailed] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaSelectionSeqRef = useRef(0);

  const activeStatuses = statuses.filter((st) => isStatusActive(st));
  const myStatuses = activeStatuses.filter((st) => st.authorId === currentUser.id);
  const otherStatuses = activeStatuses.filter((st) => st.authorId !== currentUser.id);
  const unseenStatuses = otherStatuses.filter((st) => !st.viewedByMe);
  const seenStatuses = otherStatuses.filter((st) => st.viewedByMe);

  useEffect(() => {
    const urlToRevoke = selectedMedia?.previewUrl;
    return () => {
      if (urlToRevoke) {
        URL.revokeObjectURL(urlToRevoke);
      }
    };
  }, [selectedMedia?.previewUrl]);

  const clearSelectedMedia = () => {
    mediaSelectionSeqRef.current += 1;
    setSelectedMedia((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
    setPreviewRenderFailed(false);
  };

  const openCreator = (kind: Exclude<StatusComposerKind, null>) => {
    clearSelectedMedia();
    setText('');
    setFileError(null);
    setIsPreparingMedia(false);
    setBgToken(kind === 'photo' || kind === 'video' ? 'night' : 'violet');
    setComposerViewsVisibility(privacySettings.statusViewsVisibility ?? 'private');
    setComposerKind(kind);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Always reset value so the same file can be re-picked on retry
    e.target.value = '';
    if (!file || !composerKind || composerKind === 'text') return;

    const seq = ++mediaSelectionSeqRef.current;
    setFileError(null);
    setPreviewRenderFailed(false);
    setIsPreparingMedia(true);

    try {
      const checked = await validateAndPrepareStatusMedia(file, composerKind, {
        name: file.name || (composerKind === 'photo' ? 'statut.jpg' : 'statut.mp4'),
      });

      if (mediaSelectionSeqRef.current !== seq) return;

      if (
        !checked.valid ||
        !checked.buffer ||
        !checked.mimeType ||
        !checked.extension
      ) {
        clearSelectedMedia();
        setFileError(
          checked.error ??
            'Impossible de lire le fichier sur cet appareil. Réessaie en sélectionnant à nouveau le fichier.'
        );
        return;
      }

      // Build preview URL from the in-memory ArrayBuffer Blob so Android content:// permission revocation never breaks preview
      const inMemoryBlob = new Blob([checked.buffer], { type: checked.mimeType });
      const previewUrl = URL.createObjectURL(inMemoryBlob);

      setSelectedMedia((prev) => {
        if (prev?.previewUrl) {
          URL.revokeObjectURL(prev.previewUrl);
        }
        return {
          file,
          prebufferedBytes: checked.buffer as ArrayBuffer,
          originalFilename: checked.originalFilename ?? file.name ?? `statut.${checked.extension}`,
          mimeType: checked.mimeType as string,
          byteSize: checked.byteSize ?? checked.buffer!.byteLength,
          extension: checked.extension as string,
          kind: composerKind === 'video' ? 'video' : 'image',
          previewUrl,
        };
      });
    } catch (err) {
      if (mediaSelectionSeqRef.current !== seq) return;
      console.error('[QUID IBI Status] Local media preparation error:', err);
      clearSelectedMedia();
      setFileError(
        'Échec de lecture du fichier sur cet appareil. Vérifie qu’il est bien disponible hors ligne puis réessaie.'
      );
    } finally {
      if (mediaSelectionSeqRef.current === seq) {
        setIsPreparingMedia(false);
      }
    }
  };

  const handlePublish = async () => {
    if (!composerKind || isPreparingMedia || isPublishing) return;

    if (composerKind !== 'text' && !selectedMedia) {
      setFileError(
        `Sélectionne ${composerKind === 'photo' ? 'une photo' : 'une vidéo'} à publier.`
      );
      return;
    }
    if (composerKind === 'text' && !text.trim()) {
      return;
    }

    setFileError(null);
    const result = await onCreateStatus({
      kind: composerKind,
      text: text.trim(),
      backgroundToken: bgToken,
      audience: privacySettings.statusAudience,
      excludedUserIds: privacySettings.statusExcludedUserIds,
      allowedUserIds: privacySettings.statusAllowedUserIds,
      viewsVisibility: composerViewsVisibility,
      file: selectedMedia?.file ?? null,
      prebufferedBytes: selectedMedia?.prebufferedBytes,
      originalFilename: selectedMedia?.originalFilename,
    });

    if (result && result.ok === false) {
      setFileError(result.error || 'Échec d’enregistrement du statut.');
      return;
    }

    clearSelectedMedia();
    setText('');
    setComposerKind(null);
  };

  const totalMyViews = myStatuses.reduce(
    (acc, s) => acc + Math.max(s.viewCount ?? 0, s.viewers.length),
    0
  );

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Top Header */}
      <div className="px-4 pt-5 pb-3 shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
              Statuts
            </h1>
            <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
              Publications éphémères réelles (24 heures)
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => openCreator('text')}
              aria-label="Créer un statut texte"
              className="min-h-[38px] px-3 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#7C4DFF]/15 transition-colors"
            >
              <Type className="w-3.5 h-3.5 text-[#7C4DFF]" />
              <span>Texte</span>
            </button>
            <button
              type="button"
              onClick={() => openCreator('photo')}
              aria-label="Créer un statut photo"
              className="min-h-[38px] px-3 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#7C4DFF]/15 transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-[#FF4F9A]" />
              <span>Photo</span>
            </button>
            <button
              type="button"
              onClick={() => openCreator('video')}
              aria-label="Créer un statut vidéo"
              className="min-h-[38px] px-3 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#7C4DFF]/15 transition-colors"
            >
              <Film className="w-3.5 h-3.5 text-[#2EE6C5]" />
              <span>Vidéo</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-28 space-y-6">
        {/* Mon statut */}
        <section>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1B1530]/55 dark:text-[#F8F6FF]/55">
              Mon statut
            </h2>
            <button
              type="button"
              onClick={onOpenPrivacyModal}
              className="text-[11px] font-semibold text-[#7C4DFF] hover:underline cursor-pointer"
            >
              Confidentialité
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#ECE8F8]/70 dark:bg-[#ECE8F8]/8 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                if (myStatuses.length > 0) {
                  onOpenViewer(0, myStatuses);
                } else {
                  openCreator('text');
                }
              }}
              className="flex-1 flex items-center gap-3.5 text-left min-w-0 cursor-pointer"
            >
              <div className="relative shrink-0">
                <QIAvatar
                  initials={currentUser.initials}
                  styleId={currentUser.avatarStyle}
                  avatarUrl={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  size="md"
                  hasUnseenStatus={myStatuses.length > 0}
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#7C4DFF] text-[#F8F6FF] flex items-center justify-center ring-2 ring-[#F8F6FF] dark:ring-[#1B1530]">
                  <Plus className="w-3 h-3" />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                  {myStatuses.length > 0 ? 'Voir mon statut' : 'Ajouter un statut'}
                </p>
                <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                  {myStatuses.length > 0
                    ? `${myStatuses.length} publication(s) active(s) · ${formatShortTime(myStatuses[0].createdAt)}`
                    : 'Partage un texte, une photo ou une vidéo'}
                </p>
              </div>
            </button>

            {myStatuses.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenViewer(0, myStatuses)}
                className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C4DFF] px-3 py-1.5 rounded-full bg-[#7C4DFF]/12 cursor-pointer hover:bg-[#7C4DFF]/20 transition-colors"
                title="Consulter les vues"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="tabular-nums font-bold">
                  {totalMyViews} vue{totalMyViews > 1 ? 's' : ''}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Récents non vus */}
        {unseenStatuses.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#7C4DFF]">
              Mises à jour récentes
            </h2>
            <div className="space-y-1">
              {unseenStatuses.map((st) => {
                const author = contactsMap.get(st.authorId);
                const displayName = author?.displayName || `Contact (${st.authorId.slice(0, 8)})`;
                const username = author?.username || 'contact';
                const initials = author?.initials || 'QI';
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      const idx = otherStatuses.findIndex((s) => s.id === st.id);
                      onOpenViewer(Math.max(0, idx), otherStatuses);
                    }}
                    className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/8 text-left cursor-pointer transition-colors overflow-hidden"
                  >
                    <div className="shrink-0">
                      <QIAvatar
                        initials={initials}
                        styleId={author?.avatarStyle || 'orbit'}
                        avatarUrl={author?.avatarUrl}
                        size="md"
                        hasUnseenStatus
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                        {displayName}
                      </p>
                      <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 truncate">
                        @{username} · {formatShortTime(st.createdAt)} ·{' '}
                        {st.kind === 'video' ? 'Vidéo' : st.kind === 'photo' ? 'Photo' : 'Texte'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Déjà vus */}
        {seenStatuses.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1B1530]/55 dark:text-[#F8F6FF]/55">
              Déjà vus
            </h2>
            <div className="space-y-1">
              {seenStatuses.map((st) => {
                const author = contactsMap.get(st.authorId);
                const displayName = author?.displayName || `Contact (${st.authorId.slice(0, 8)})`;
                const username = author?.username || 'contact';
                const initials = author?.initials || 'QI';
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      const idx = otherStatuses.findIndex((s) => s.id === st.id);
                      onOpenViewer(Math.max(0, idx), otherStatuses);
                    }}
                    className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/8 text-left cursor-pointer opacity-80 overflow-hidden"
                  >
                    <div className="shrink-0">
                      <QIAvatar
                        initials={initials}
                        styleId={author?.avatarStyle || 'orbit'}
                        avatarUrl={author?.avatarUrl}
                        size="md"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                        {displayName}
                      </p>
                      <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                        @{username} · {formatShortTime(st.createdAt)} ·{' '}
                        {st.kind === 'video' ? 'Vidéo' : st.kind === 'photo' ? 'Photo' : 'Texte'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {activeStatuses.length === 0 && (
          <QIEmptyState
            icon={<Camera className="w-7 h-7" />}
            title="Aucun statut actif"
            description="Les statuts proviennent directement de Supabase et disparaissent après 24 heures. Publie le premier !"
            actionLabel="Publier un statut texte"
            onAction={() => openCreator('text')}
          />
        )}
      </div>

      {/* Creation Modal */}
      <QIModal
        open={composerKind !== null}
        onClose={() => {
          if (!isPublishing && !isPreparingMedia) {
            clearSelectedMedia();
            setComposerKind(null);
          }
        }}
        title={
          composerKind === 'photo'
            ? 'Nouveau statut photo'
            : composerKind === 'video'
            ? 'Nouveau statut vidéo'
            : 'Nouveau statut texte'
        }
        subtitle="Visible par tes contacts autorisés pendant 24 heures"
        reduceMotion={reduceMotion}
      >
        <div className="space-y-4 max-w-full overflow-hidden">
          {/* Privacy row */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 overflow-hidden">
            <div className="min-w-0 flex-1 pr-2">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF]">
                Confidentialité
              </p>
              <p className="text-[11px] text-[#7C4DFF] truncate">
                {privacySettings.statusAudience === 'everyone'
                  ? 'Tout le monde'
                  : privacySettings.statusAudience === 'contacts'
                  ? 'Mes contacts'
                  : privacySettings.statusAudience === 'contacts_except'
                  ? `Mes contacts sauf (${privacySettings.statusExcludedUserIds.length} exclus)`
                  : `Partager uniquement avec (${privacySettings.statusAllowedUserIds.length} autorisés)`}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPrivacyModal}
              className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full bg-[#7C4DFF] text-[#F8F6FF] cursor-pointer hover:bg-[#7C4DFF]/90 transition-colors"
            >
              Modifier
            </button>
          </div>

          {/* Views visibility toggle for this publication */}
          <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-[#ECE8F8]/70 dark:bg-[#ECE8F8]/8">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF]">
                Visibilité des vues
              </p>
              <p className="text-[11px] text-[#1B1530]/65 dark:text-[#F8F6FF]/65 truncate">
                {composerViewsVisibility === 'public'
                  ? 'Total visible par les contacts (liste privée)'
                  : 'Visible uniquement par toi'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-full bg-[#F8F6FF] dark:bg-[#1B1530] shrink-0">
              <button
                type="button"
                onClick={() => setComposerViewsVisibility('private')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  composerViewsVisibility === 'private'
                    ? 'bg-[#7C4DFF] text-[#F8F6FF]'
                    : 'text-[#1B1530]/70 dark:text-[#F8F6FF]/70'
                }`}
              >
                <Lock className="w-3 h-3" />
                <span>Privées</span>
              </button>
              <button
                type="button"
                onClick={() => setComposerViewsVisibility('public')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  composerViewsVisibility === 'public'
                    ? 'bg-[#2EE6C5] text-[#1B1530]'
                    : 'text-[#1B1530]/70 dark:text-[#F8F6FF]/70'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>Publiques</span>
              </button>
            </div>
          </div>

          {/* Hidden native file input aligned with quiibi-status-media allowed formats */}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept={
              composerKind === 'video'
                ? 'video/mp4,.mp4,.m4v'
                : 'image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif'
            }
            onChange={(e) => void handleFileChange(e)}
          />

          {/* Media preview / File picker */}
          {composerKind !== 'text' && (
            <div className="space-y-2">
              {isPreparingMedia ? (
                <div className="w-full py-10 px-4 rounded-3xl border-2 border-dashed border-[#7C4DFF]/40 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 flex flex-col items-center justify-center gap-2.5">
                  <Loader2 className="w-7 h-7 text-[#7C4DFF] animate-spin" />
                  <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF]">
                    Lecture et vérification du fichier…
                  </p>
                </div>
              ) : !selectedMedia ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-7 px-4 rounded-3xl border-2 border-dashed border-[#7C4DFF]/40 hover:border-[#7C4DFF] bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 flex flex-col items-center justify-center gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="w-12 h-12 rounded-full bg-[#7C4DFF]/15 flex items-center justify-center text-[#7C4DFF]">
                    {composerKind === 'photo' ? (
                      <ImageIcon className="w-6 h-6" />
                    ) : (
                      <Film className="w-6 h-6" />
                    )}
                  </div>
                  <div className="text-center">
                    <p className="text-xs font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                      {composerKind === 'photo'
                        ? 'Choisir une photo depuis ton appareil'
                        : 'Choisir une vidéo depuis ton appareil'}
                    </p>
                    <p className="text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 mt-0.5">
                      {composerKind === 'photo'
                        ? 'JPEG, PNG ou WebP (max 15 Mo)'
                        : 'Vidéo MP4 uniquement (max 50 Mo)'}
                    </p>
                  </div>
                </button>
              ) : (
                <div className="relative rounded-3xl overflow-hidden bg-black/75 border border-[#ECE8F8]/20 flex flex-col items-center justify-center p-2.5 max-h-60">
                  {composerKind === 'photo' && !previewRenderFailed && (
                    <img
                      src={selectedMedia.previewUrl}
                      alt="Aperçu sélectionné"
                      onError={() => setPreviewRenderFailed(true)}
                      className="max-h-48 max-w-full object-contain rounded-2xl"
                    />
                  )}
                  {composerKind === 'photo' && previewRenderFailed && (
                    <div className="py-6 px-4 text-center text-white/90 space-y-1.5">
                      <ImageIcon className="w-8 h-8 mx-auto text-[#2EE6C5]" />
                      <p className="text-xs font-semibold">
                        Photo {selectedMedia.extension.toUpperCase()} prête pour l’envoi
                      </p>
                      <p className="text-[11px] text-white/65">
                        L’aperçu natif n’est pas décodé ici mais le fichier est lu et valide.
                      </p>
                    </div>
                  )}
                  {composerKind === 'video' && (
                    <video
                      src={selectedMedia.previewUrl}
                      controls
                      playsInline
                      className="max-h-48 max-w-full rounded-2xl"
                    />
                  )}
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isPublishing}
                      className="p-1.5 rounded-full bg-black/65 text-white hover:bg-black/85 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      title="Changer de fichier"
                      aria-label="Changer de fichier"
                    >
                      <UploadCloud className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={clearSelectedMedia}
                      disabled={isPublishing}
                      className="p-1.5 rounded-full bg-red-600/85 text-white hover:bg-red-600 cursor-pointer"
                      title="Supprimer"
                      aria-label="Supprimer le fichier"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] text-white/85 mt-1.5 truncate max-w-full px-2">
                    {selectedMedia.originalFilename} · {selectedMedia.extension.toUpperCase()} ·{' '}
                    {formatFileSize(selectedMedia.byteSize)}
                  </p>
                </div>
              )}

              {fileError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl bg-red-500/10 border border-red-500/25 px-3 py-2 text-xs text-red-600 dark:text-red-400"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{fileError}</span>
                </div>
              )}
            </div>
          )}

          {/* Text status live preview box */}
          {composerKind === 'text' && (
            <div className="space-y-2">
              <div
                className={`rounded-3xl p-5 min-h-[140px] flex flex-col items-center justify-center text-center overflow-hidden break-words max-w-full shadow-inner ${
                  BG_OPTIONS.find((b) => b.id === bgToken)?.classes ??
                  'bg-[#7C4DFF] text-[#F8F6FF]'
                }`}
              >
                <p className="font-display text-lg font-bold max-w-full break-words">
                  {text.trim() || 'Écris ce que tu vis maintenant…'}
                </p>
              </div>
              {fileError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl bg-red-500/10 border border-red-500/25 px-3 py-2 text-xs text-red-600 dark:text-red-400"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{fileError}</span>
                </div>
              )}
            </div>
          )}

          {/* Color choices for text / backdrop */}
          <div className="grid grid-cols-4 gap-2">
            {BG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-label={`Couleur ${opt.label}`}
                onClick={() => setBgToken(opt.id)}
                className={`py-2 px-1 rounded-xl text-xs font-semibold cursor-pointer border-2 truncate ${
                  opt.classes
                } ${
                  bgToken === opt.id
                    ? 'border-[#2EE6C5] ring-2 ring-[#2EE6C5]/40'
                    : 'border-transparent opacity-85'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <QITextField
            label={composerKind === 'text' ? 'Message du statut' : 'Légende (optionnelle)'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              composerKind === 'text'
                ? 'Ex. En route pour le salon 🚀'
                : 'Ajouter une légende…'
            }
          />

          <div className="flex justify-end gap-2 pt-2">
            <QIButton
              variant="ghost"
              onClick={() => {
                if (!isPublishing && !isPreparingMedia) {
                  clearSelectedMedia();
                  setComposerKind(null);
                }
              }}
              disabled={isPublishing || isPreparingMedia}
            >
              Annuler
            </QIButton>
            <QIButton
              variant="accent"
              onClick={() => void handlePublish()}
              disabled={
                isPublishing ||
                isPreparingMedia ||
                (composerKind === 'text' && !text.trim()) ||
                (composerKind !== 'text' && !selectedMedia)
              }
            >
              {isPublishing ? 'Publication…' : 'Publier pour 24h'}
            </QIButton>
          </div>
        </div>
      </QIModal>

      {/* Screen 27: Owner Viewers & Stats Visibility BottomSheet */}
      <QIBottomSheet
        open={viewersTarget !== null && viewersTarget.authorId === currentUser.id}
        onClose={onCloseViewers}
        title={`Vues du statut (${Math.max(
          viewersTarget?.viewCount ?? 0,
          viewersTarget?.viewers.length ?? 0
        )})`}
        reduceMotion={reduceMotion}
      >
        {viewersTarget && viewersTarget.authorId === currentUser.id && (
          <div className="space-y-4">
            {/* Post-publication views visibility toggle */}
            {onToggleStatusViewsVisibility && (
              <div className="p-3.5 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF]">
                    Visibilité du nombre de vues
                  </p>
                  {isUpdatingViewsVisibility && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C4DFF]" />
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isUpdatingViewsVisibility}
                    onClick={() => {
                      if ((viewersTarget.viewsVisibility ?? 'private') !== 'private') {
                        void onToggleStatusViewsVisibility(viewersTarget, 'private');
                      }
                    }}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                      (viewersTarget.viewsVisibility ?? 'private') === 'private'
                        ? 'bg-[#7C4DFF] text-[#F8F6FF]'
                        : 'bg-[#F8F6FF] dark:bg-[#1B1530] text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Vues privées</span>
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingViewsVisibility}
                    onClick={() => {
                      if (viewersTarget.viewsVisibility !== 'public') {
                        void onToggleStatusViewsVisibility(viewersTarget, 'public');
                      }
                    }}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                      viewersTarget.viewsVisibility === 'public'
                        ? 'bg-[#2EE6C5] text-[#1B1530]'
                        : 'bg-[#F8F6FF] dark:bg-[#1B1530] text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Vues publiques</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#1B1530]/65 dark:text-[#F8F6FF]/65 leading-snug">
                  {viewersTarget.viewsVisibility === 'public'
                    ? 'Les contacts autorisés voient le total des vues. La liste nominative des visiteurs reste privée et réservée à toi seul.'
                    : 'Seul toi vois le nombre de vues et la liste des personnes ayant consulté ce statut.'}
                </p>
              </div>
            )}

            {viewersTarget.viewers.length === 0 ? (
              <p className="text-sm text-[#1B1530]/65 dark:text-[#F8F6FF]/65 py-4 text-center">
                Personne n’a encore vu ce statut.
              </p>
            ) : (
              <div className="space-y-2">
                {viewersTarget.viewers.map((entry) => {
                  const viewer = contactsMap.get(entry.userId);
                  const displayName =
                    viewer?.displayName || `Utilisateur (${entry.userId.slice(0, 8)})`;
                  const username = viewer?.username || 'contact';
                  const fallbackInitials = displayName.slice(0, 2).toUpperCase() || 'QI';
                  const fallbackAvatar = viewer || {
                    id: entry.userId,
                    username,
                    displayName,
                    bio: '',
                    city: '',
                    avatarStyle: 'orbit' as const,
                    avatarPath: null,
                    avatarUrl: null,
                    discoverability: 'everyone' as const,
                    initials: fallbackInitials,
                    isOnline: false,
                    lastSeenLabel: 'Hors ligne',
                  };

                  return (
                    <QIUserCard
                      key={entry.userId}
                      user={fallbackAvatar}
                      subtitle={`Vu à ${formatShortTime(entry.viewedAt)}`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
      </QIBottomSheet>
    </div>
  );
};
