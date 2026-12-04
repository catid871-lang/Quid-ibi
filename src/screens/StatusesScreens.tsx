import React, { useState } from 'react';
import { Camera, Eye, Film, Plus, Type } from 'lucide-react';
import type { StatusItem, UserProfile } from '../types/quidibi';
import { formatShortTime, isStatusActive } from '../utils/quidibiLogic';
import { QIAvatar } from '../components/ui/QIAvatar';
import { QIBottomSheet } from '../components/ui/QIBottomSheet';
import { QIButton } from '../components/ui/QIButton';
import { QIEmptyState } from '../components/ui/QIEmptyState';
import { QIModal } from '../components/ui/QIModal';
import { QITextField } from '../components/ui/QITextField';
import { QIUserCard } from '../components/ui/QIUserCard';

export type StatusComposerKind = 'text' | 'photo' | 'video' | null;

interface StatusesScreensProps {
  statuses: StatusItem[];
  currentUser: UserProfile;
  contactsMap: Map<string, UserProfile>;
  reduceMotion: boolean;
  onOpenViewer: (statusIndex: number, filteredStatuses: StatusItem[]) => void;
  onCreateStatus: (payload: {
    kind: 'text' | 'photo' | 'video';
    text: string;
    caption?: string;
    backgroundToken: StatusItem['backgroundToken'];
    mediaVariant?: StatusItem['mediaVariant'];
  }) => void;
  viewersTarget: StatusItem | null;
  onCloseViewers: () => void;
}

const BG_OPTIONS: { id: StatusItem['backgroundToken']; label: string; classes: string }[] = [
  { id: 'violet', label: 'Violet', classes: 'bg-[#7C4DFF] text-[#F8F6FF]' },
  { id: 'pink', label: 'Rose vif', classes: 'bg-[#FF4F9A] text-[#1B1530]' },
  { id: 'turquoise', label: 'Turquoise', classes: 'bg-[#2EE6C5] text-[#1B1530]' },
  { id: 'night', label: 'Violet nuit', classes: 'bg-[#1B1530] text-[#F8F6FF]' },
];

const MEDIA_PRESETS: { id: NonNullable<StatusItem['mediaVariant']>; label: string }[] = [
  { id: 'kinshasa', label: 'Coucher de soleil sur le Congo' },
  { id: 'studio', label: 'Ambiance Studio Gombe' },
  { id: 'sunset', label: 'Soirée AI DAY Kinshasa' },
  { id: 'neon', label: 'Atelier Créatif Cayo Nexus' },
];

export const StatusesListView: React.FC<StatusesScreensProps> = ({
  statuses,
  currentUser,
  contactsMap,
  reduceMotion,
  onOpenViewer,
  onCreateStatus,
  viewersTarget,
  onCloseViewers,
}) => {
  const [composerKind, setComposerKind] = useState<StatusComposerKind>(null);
  const [text, setText] = useState('');
  const [caption, setCaption] = useState('');
  const [bgToken, setBgToken] = useState<StatusItem['backgroundToken']>('violet');
  const [mediaVariant, setMediaVariant] =
    useState<NonNullable<StatusItem['mediaVariant']>>('kinshasa');

  const activeStatuses = statuses.filter((st) => isStatusActive(st));
  const myStatuses = activeStatuses.filter((st) => st.authorId === currentUser.id);
  const otherStatuses = activeStatuses.filter((st) => st.authorId !== currentUser.id);
  const unseenStatuses = otherStatuses.filter((st) => !st.viewedByMe);
  const seenStatuses = otherStatuses.filter((st) => st.viewedByMe);

  const openCreator = (kind: Exclude<StatusComposerKind, null>) => {
    setText('');
    setCaption('');
    setBgToken(kind === 'photo' ? 'night' : kind === 'video' ? 'pink' : 'violet');
    setComposerKind(kind);
  };

  const handlePublish = () => {
    if (!composerKind) return;
    const finalText =
      text.trim() ||
      (composerKind === 'photo'
        ? MEDIA_PRESETS.find((m) => m.id === mediaVariant)?.label ?? 'Instant photo'
        : composerKind === 'video'
        ? MEDIA_PRESETS.find((m) => m.id === mediaVariant)?.label ?? 'Capsule vidéo'
        : '');
    if (!finalText) return;

    onCreateStatus({
      kind: composerKind,
      text: finalText,
      caption: caption.trim() || undefined,
      backgroundToken: bgToken,
      mediaVariant: composerKind === 'text' ? undefined : mediaVariant,
    });
    setComposerKind(null);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
              Statuts
            </h1>
            <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
              Publications éphémères de 24 heures
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openCreator('text')}
              aria-label="Créer un statut texte"
              className="min-h-[40px] px-3 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#7C4DFF]/15"
            >
              <Type className="w-3.5 h-3.5 text-[#7C4DFF]" />
              <span>Texte</span>
            </button>
            <button
              type="button"
              onClick={() => openCreator('photo')}
              aria-label="Créer un statut photo"
              className="min-h-[40px] px-3 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#7C4DFF]/15"
            >
              <Camera className="w-3.5 h-3.5 text-[#FF4F9A]" />
              <span>Photo</span>
            </button>
            <button
              type="button"
              onClick={() => openCreator('video')}
              aria-label="Créer un statut vidéo"
              className="min-h-[40px] px-3 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#7C4DFF]/15"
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
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#1B1530]/55 dark:text-[#F8F6FF]/55 mb-2">
            Mon statut
          </h2>
          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#ECE8F8]/70 dark:bg-[#ECE8F8]/8">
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
              <div className="relative">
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
              <div className="min-w-0">
                <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
                  {myStatuses.length > 0 ? 'Voir mon statut' : 'Ajouter un statut'}
                </p>
                <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                  {myStatuses.length > 0
                    ? `${myStatuses.length} publication(s) · Expire dans 24h`
                    : 'Partage un texte, une photo ou une vidéo pour 24h'}
                </p>
              </div>
            </button>

            {myStatuses.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenViewer(0, myStatuses)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C4DFF] px-2.5 py-1.5 rounded-full bg-[#7C4DFF]/12 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="tabular-nums">{myStatuses[0].viewers.length}</span>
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
                if (!author) return null;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      const idx = activeStatuses.findIndex((s) => s.id === st.id);
                      onOpenViewer(Math.max(0, idx), activeStatuses);
                    }}
                    className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/8 text-left cursor-pointer transition-colors"
                  >
                    <QIAvatar
                      initials={author.initials}
                      styleId={author.avatarStyle}
                      size="md"
                      hasUnseenStatus
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                        {author.displayName}
                      </p>
                      <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 truncate">
                        @{author.username} · {formatShortTime(st.createdAt)} ·{' '}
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
                if (!author) return null;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      const idx = activeStatuses.findIndex((s) => s.id === st.id);
                      onOpenViewer(Math.max(0, idx), activeStatuses);
                    }}
                    className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/8 text-left cursor-pointer opacity-80"
                  >
                    <QIAvatar initials={author.initials} styleId={author.avatarStyle} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                        {author.displayName}
                      </p>
                      <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                        @{author.username} · {formatShortTime(st.createdAt)}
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
            description="Les statuts disparaissent automatiquement après 24 heures. Publie le premier !"
            actionLabel="Publier un statut texte"
            onAction={() => openCreator('text')}
          />
        )}
      </div>

      {/* Create Text / Photo / Video Status Modal (Screens 24, 25, 26) */}
      <QIModal
        open={composerKind !== null}
        onClose={() => setComposerKind(null)}
        title={
          composerKind === 'photo'
            ? 'Nouveau statut photo'
            : composerKind === 'video'
            ? 'Nouveau statut vidéo'
            : 'Nouveau statut texte'
        }
        subtitle="Visible par tes contacts pendant 24 heures"
        reduceMotion={reduceMotion}
      >
        <div className="space-y-4">
          <div
            className={`rounded-3xl p-6 min-h-[160px] flex flex-col items-center justify-center text-center ${
              BG_OPTIONS.find((b) => b.id === bgToken)?.classes ?? 'bg-[#7C4DFF] text-[#F8F6FF]'
            }`}
          >
            {composerKind !== 'text' && (
              <span className="text-[11px] font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-[#1B1530]/25 text-[#F8F6FF] mb-2">
                {composerKind === 'video' ? 'Aperçu Vidéo (démo)' : 'Aperçu Photo (démo)'}
              </span>
            )}
            <p className="font-display text-lg font-bold">
              {text.trim() ||
                (composerKind === 'text'
                  ? 'Écris ce que tu vis maintenant…'
                  : MEDIA_PRESETS.find((m) => m.id === mediaVariant)?.label)}
            </p>
            {caption.trim() && <p className="text-xs opacity-85 mt-2">{caption}</p>}
          </div>

          {composerKind !== 'text' && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#1B1530]/75 dark:text-[#F8F6FF]/80">
                Choisir un média local de démonstration
              </p>
              <div className="grid grid-cols-2 gap-2">
                {MEDIA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setMediaVariant(preset.id)}
                    className={`p-2.5 rounded-xl text-left text-xs font-medium border cursor-pointer ${
                      mediaVariant === preset.id
                        ? 'border-[#7C4DFF] bg-[#7C4DFF]/12 text-[#7C4DFF]'
                        : 'border-transparent bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 text-[#1B1530] dark:text-[#F8F6FF]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            {BG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-label={`Couleur ${opt.label}`}
                onClick={() => setBgToken(opt.id)}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer border-2 ${
                  opt.classes
                } ${bgToken === opt.id ? 'border-[#2EE6C5]' : 'border-transparent opacity-80'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <QITextField
            label={composerKind === 'text' ? 'Ton message' : 'Titre / moment'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              composerKind === 'text'
                ? 'Ex. En route pour l’AI DAY 🚀'
                : 'Légende principale…'
            }
          />

          {composerKind !== 'text' && (
            <QITextField
              label="Légende complémentaire (optionnelle)"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Ajouter un détail…"
            />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <QIButton variant="ghost" onClick={() => setComposerKind(null)}>
              Annuler
            </QIButton>
            <QIButton variant="accent" onClick={handlePublish}>
              Publier pour 24h
            </QIButton>
          </div>
        </div>
      </QIModal>

      {/* Screen 27: Liste des personnes ayant vu un statut */}
      <QIBottomSheet
        open={viewersTarget !== null}
        onClose={onCloseViewers}
        title={`Vues du statut (${viewersTarget?.viewers.length ?? 0})`}
        reduceMotion={reduceMotion}
      >
        {viewersTarget && viewersTarget.viewers.length === 0 ? (
          <p className="text-sm text-[#1B1530]/65 dark:text-[#F8F6FF]/65 py-4 text-center">
            Personne n’a encore vu ce statut.
          </p>
        ) : (
          <div className="space-y-2">
            {viewersTarget?.viewers.map((entry) => {
              const viewer = contactsMap.get(entry.userId);
              if (!viewer) return null;
              return (
                <QIUserCard
                  key={entry.userId}
                  user={viewer}
                  subtitle={`Vu à ${formatShortTime(entry.viewedAt)}`}
                />
              );
            })}
          </div>
        )}
      </QIBottomSheet>
    </div>
  );
};
