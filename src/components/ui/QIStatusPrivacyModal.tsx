import React, { useEffect, useState } from 'react';
import { Check, Globe, Lock, Search, ShieldCheck, Users } from 'lucide-react';
import type { StatusAudience, StatusViewVisibility, UserProfile } from '../../types/quidibi';
import { QIAvatar } from './QIAvatar';
import { QIModal } from './QIModal';
import { QIButton } from './QIButton';

export interface QIStatusPrivacyModalProps {
  open: boolean;
  onClose: () => void;
  contacts: UserProfile[];
  currentAudience: StatusAudience;
  currentExcludedIds: string[];
  currentAllowedIds: string[];
  currentViewsVisibility?: StatusViewVisibility;
  onSave: (
    audience: StatusAudience,
    excludedIds: string[],
    allowedIds: string[],
    viewsVisibility: StatusViewVisibility
  ) => void;
  reduceMotion: boolean;
}

export const QIStatusPrivacyModal: React.FC<QIStatusPrivacyModalProps> = ({
  open,
  onClose,
  contacts,
  currentAudience,
  currentExcludedIds,
  currentAllowedIds,
  currentViewsVisibility = 'private',
  onSave,
  reduceMotion,
}) => {
  const [audience, setAudience] = useState<StatusAudience>(currentAudience);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set(currentExcludedIds));
  const [allowedIds, setAllowedIds] = useState<Set<string>>(new Set(currentAllowedIds));
  const [viewsVisibility, setViewsVisibility] = useState<StatusViewVisibility>(
    currentViewsVisibility
  );
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setAudience(currentAudience);
    setExcludedIds(new Set(currentExcludedIds));
    setAllowedIds(new Set(currentAllowedIds));
    setViewsVisibility(currentViewsVisibility);
  }, [open, currentAudience, currentExcludedIds, currentAllowedIds, currentViewsVisibility]);

  const activeContacts = contacts.filter((c) => !c.isBlocked);
  const filteredContacts = activeContacts.filter(
    (c) =>
      c.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const toggleExcluded = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllowed = (id: string) => {
    setAllowedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isCustomSelectionEmpty = audience === 'custom' && allowedIds.size === 0;

  const handleConfirm = () => {
    if (isCustomSelectionEmpty) return;
    onSave(
      audience,
      Array.from(excludedIds),
      Array.from(allowedIds),
      viewsVisibility
    );
    onClose();
  };

  return (
    <QIModal
      open={open}
      onClose={onClose}
      title="Confidentialité des statuts"
      subtitle="Choisis qui peut voir tes publications de 24h"
      reduceMotion={reduceMotion}
    >
      <div className="space-y-4">
        {/* Audience options */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setAudience('everyone')}
            className={`w-full flex items-start gap-3 p-3.5 rounded-2xl text-left border cursor-pointer transition-colors ${
              audience === 'everyone'
                ? 'border-[#7C4DFF] bg-[#7C4DFF]/10 text-[#1B1530] dark:text-[#F8F6FF]'
                : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/12 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
            }`}
          >
            <span className="w-9 h-9 rounded-xl bg-[#2EE6C5]/20 text-[#1B1530] dark:text-[#2EE6C5] flex items-center justify-center shrink-0 mt-0.5">
              <Globe className="w-4 h-4" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-display font-semibold text-sm">Tout le monde</p>
              <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 mt-0.5">
                Tous les utilisateurs de QUID IBI (hors utilisateurs bloqués).
              </p>
            </div>
            {audience === 'everyone' && (
              <Check className="w-5 h-5 text-[#7C4DFF] shrink-0 self-center" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAudience('contacts')}
            className={`w-full flex items-start gap-3 p-3.5 rounded-2xl text-left border cursor-pointer transition-colors ${
              audience === 'contacts'
                ? 'border-[#7C4DFF] bg-[#7C4DFF]/10 text-[#1B1530] dark:text-[#F8F6FF]'
                : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/12 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
            }`}
          >
            <span className="w-9 h-9 rounded-xl bg-[#7C4DFF]/15 text-[#7C4DFF] flex items-center justify-center shrink-0 mt-0.5">
              <Users className="w-4 h-4" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-display font-semibold text-sm">Mes contacts</p>
              <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 mt-0.5">
                Tous tes contacts acceptés (hors utilisateurs bloqués). C’est le mode par défaut.
              </p>
            </div>
            {audience === 'contacts' && (
              <Check className="w-5 h-5 text-[#7C4DFF] shrink-0 self-center" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAudience('contacts_except')}
            className={`w-full flex items-start gap-3 p-3.5 rounded-2xl text-left border cursor-pointer transition-colors ${
              audience === 'contacts_except'
                ? 'border-[#7C4DFF] bg-[#7C4DFF]/10 text-[#1B1530] dark:text-[#F8F6FF]'
                : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/12 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
            }`}
          >
            <span className="w-9 h-9 rounded-xl bg-[#FF4F9A]/15 text-[#FF4F9A] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-display font-semibold text-sm">Mes contacts sauf…</p>
              <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 mt-0.5">
                Tous tes contacts acceptés, à l’exception des personnes sélectionnées.
              </p>
            </div>
            {audience === 'contacts_except' && (
              <Check className="w-5 h-5 text-[#7C4DFF] shrink-0 self-center" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setAudience('custom')}
            className={`w-full flex items-start gap-3 p-3.5 rounded-2xl text-left border cursor-pointer transition-colors ${
              audience === 'custom'
                ? 'border-[#7C4DFF] bg-[#7C4DFF]/10 text-[#1B1530] dark:text-[#F8F6FF]'
                : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/12 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
            }`}
          >
            <span className="w-9 h-9 rounded-xl bg-[#2EE6C5]/25 text-[#1B1530] dark:text-[#2EE6C5] flex items-center justify-center shrink-0 mt-0.5">
              <Lock className="w-4 h-4" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-display font-semibold text-sm">Partager uniquement avec…</p>
              <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 mt-0.5">
                Restreindre la vue aux seuls contacts autorisés de ton choix.
              </p>
            </div>
            {audience === 'custom' && (
              <Check className="w-5 h-5 text-[#7C4DFF] shrink-0 self-center" />
            )}
          </button>
        </div>

        {/* Contact Selection list for contacts_except or custom */}
        {(audience === 'contacts_except' || audience === 'custom') && (
          <div className="space-y-2.5 pt-2 border-t border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF]">
                {audience === 'contacts_except'
                  ? `Sélectionne les contacts à exclure (${excludedIds.size})`
                  : `Sélectionne les contacts autorisés (${allowedIds.size})`}
              </p>
              <div className="relative w-40">
                <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-[#1B1530]/40 dark:text-[#F8F6FF]/40" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher…"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 text-xs text-[#1B1530] dark:text-[#F8F6FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
              {filteredContacts.length === 0 ? (
                <p className="text-xs text-center text-[#1B1530]/50 dark:text-[#F8F6FF]/50 py-6">
                  Aucun contact trouvé.
                </p>
              ) : (
                filteredContacts.map((contact) => {
                  const isSelected =
                    audience === 'contacts_except'
                      ? excludedIds.has(contact.id)
                      : allowedIds.has(contact.id);

                  return (
                    <button
                      key={contact.id}
                      type="button"
                      onClick={() =>
                        audience === 'contacts_except'
                          ? toggleExcluded(contact.id)
                          : toggleAllowed(contact.id)
                      }
                      className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl text-left cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#7C4DFF]/15 dark:bg-[#7C4DFF]/25'
                          : 'hover:bg-[#ECE8F8]/60 dark:hover:bg-[#ECE8F8]/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <QIAvatar
                          initials={contact.initials}
                          styleId={contact.avatarStyle}
                          avatarUrl={contact.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] truncate">
                            {contact.displayName}
                          </p>
                          <p className="text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                            @{contact.username}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors ${
                          isSelected
                            ? 'bg-[#7C4DFF] border-[#7C4DFF] text-[#F8F6FF]'
                            : 'border-[#1B1530]/30 dark:border-[#ECE8F8]/30 bg-transparent'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Views Visibility Default Setting */}
        <div className="space-y-2 pt-3 border-t border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
          <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF]">
            Visibilité des statistiques de vues (par défaut)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setViewsVisibility('private')}
              className={`flex items-start gap-2.5 p-3 rounded-2xl text-left border cursor-pointer transition-colors ${
                viewsVisibility === 'private'
                  ? 'border-[#7C4DFF] bg-[#7C4DFF]/10 text-[#1B1530] dark:text-[#F8F6FF]'
                  : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/12 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
              }`}
            >
              <Lock className="w-4 h-4 text-[#7C4DFF] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold">Vues privées</p>
                <p className="text-[11px] opacity-70 mt-0.5 leading-snug">
                  Seul toi vois le nombre de vues et la liste des visiteurs.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setViewsVisibility('public')}
              className={`flex items-start gap-2.5 p-3 rounded-2xl text-left border cursor-pointer transition-colors ${
                viewsVisibility === 'public'
                  ? 'border-[#2EE6C5] bg-[#2EE6C5]/12 text-[#1B1530] dark:text-[#F8F6FF]'
                  : 'border-[#1B1530]/10 dark:border-[#ECE8F8]/12 bg-[#ECE8F8]/40 dark:bg-[#ECE8F8]/5 text-[#1B1530]/80 dark:text-[#F8F6FF]/80'
              }`}
            >
              <Globe className="w-4 h-4 text-[#2EE6C5] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold">Vues publiques</p>
                <p className="text-[11px] opacity-70 mt-0.5 leading-snug">
                  Les personnes autorisées voient le total. La liste reste privée.
                </p>
              </div>
            </button>
          </div>
        </div>

        {isCustomSelectionEmpty && (
          <p className="text-xs text-[#FF4F9A] font-medium">
            Sélectionne au moins un contact autorisé pour utiliser l’audience personnalisée.
          </p>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
          <QIButton variant="ghost" onClick={onClose}>
            Annuler
          </QIButton>
          <QIButton
            variant="accent"
            onClick={handleConfirm}
            disabled={isCustomSelectionEmpty}
          >
            Enregistrer la confidentialité
          </QIButton>
        </div>
      </div>
    </QIModal>
  );
};
