import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Eye,
  Globe,
  Info,
  Laptop,
  Lock,
  LogOut,
  MoonStar,
  Palette,
  QrCode,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wifi,
} from 'lucide-react';
import type {
  AppLanguage,
  AvatarStyleId,
  Conversation,
  ThemeMode,
  UserProfile,
  UserSettings,
  VisibilityScope,
} from '../types/quidibi';
import {
  generateDeterministicQrMatrix,
  isQuietHoursActive,
} from '../utils/quidibiLogic';
import { validateAvatarFile } from '../services/profileService';
import { QIAvatar } from '../components/ui/QIAvatar';
import { QIButton } from '../components/ui/QIButton';
import { QIIconButton } from '../components/ui/QIIconButton';
import { QILogo } from '../components/ui/QILogo';
import { QIModal } from '../components/ui/QIModal';
import { QITextField } from '../components/ui/QITextField';

export type SettingsSubpage =
  | 'main'
  | 'profile'
  | 'edit_profile'
  | 'qr_code'
  | 'privacy'
  | 'visibility'
  | 'notifications'
  | 'dodo'
  | 'data_saver'
  | 'locked_chats'
  | 'appearance'
  | 'language'
  | 'about';

interface ActionResult {
  ok: boolean;
  error?: string;
}

interface SettingsScreensProps {
  subpage: SettingsSubpage;
  onNavigate: (page: SettingsSubpage) => void;
  currentUser: UserProfile;
  contacts: UserProfile[];
  lockedConversations: Conversation[];
  settings: UserSettings;
  onUpdateProfile: (updates: Partial<UserProfile>) => Promise<ActionResult>;
  onUploadAvatar: (file: File, prebufferedBytes?: ArrayBuffer) => Promise<ActionResult>;
  onRemoveAvatar: () => Promise<ActionResult>;
  onUpdateSettings: (updater: (prev: UserSettings) => UserSettings) => Promise<ActionResult>;
  onUnblockContact: (userId: string) => void;
  onToggleLockConversation: (convId: string) => void;
  onLogout?: () => Promise<void> | void;
  onResetDemo: () => void;
  onShowToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  onOpenStatusPrivacyModal?: () => void;
}

const SETTINGS_COPY: Record<
  AppLanguage,
  {
    header: string;
    profile: string;
    qrCode: string;
    dodo: string;
    dataSaver: string;
    lockedChats: string;
    privacy: string;
    visibility: string;
    notifications: string;
    appearance: string;
    language: string;
    about: string;
    logout: string;
  }
> = {
  fr: {
    header: 'Paramètres',
    profile: 'Mon profil',
    qrCode: 'Mon QR code',
    dodo: 'Mode Dodo',
    dataSaver: 'Économie de données',
    lockedChats: 'Conversations verrouillées',
    privacy: 'Confidentialité',
    visibility: 'Paramètres de visibilité',
    notifications: 'Notifications',
    appearance: 'Apparence et thème',
    language: 'Langue',
    about: 'À propos de QUID IBI',
    logout: 'Se déconnecter',
  },
  ln: {
    header: 'Boponi',
    profile: 'Profil na ngai',
    qrCode: 'QR code na ngai',
    dodo: 'Mode Dodo',
    dataSaver: 'Kobomba ba données',
    lockedChats: 'Masolo ekangama',
    privacy: 'Bombo',
    visibility: 'Bomonisi',
    notifications: 'Biyebisi',
    appearance: 'Lolenge & thème',
    language: 'Monoko',
    about: 'Mpo na QUID IBI',
    logout: 'Kobima',
  },
  sw: {
    header: 'Mipangilio',
    profile: 'Wasifu wangu',
    qrCode: 'Msimbo wangu wa QR',
    dodo: 'Hali ya Usiku (Dodo)',
    dataSaver: 'Kiokoa data',
    lockedChats: 'Mazungumzo yaliyofungwa',
    privacy: 'Faragha',
    visibility: 'Mwonekano',
    notifications: 'Arifa',
    appearance: 'Mwonekano na mandhari',
    language: 'Lugha',
    about: 'Kuhusu QUID IBI',
    logout: 'Ondoka',
  },
  en: {
    header: 'Settings',
    profile: 'My profile',
    qrCode: 'My QR code',
    dodo: 'Sleep Mode',
    dataSaver: 'Data Saver',
    lockedChats: 'Locked chats',
    privacy: 'Privacy',
    visibility: 'Visibility settings',
    notifications: 'Notifications',
    appearance: 'Appearance & theme',
    language: 'Language',
    about: 'About QUID IBI',
    logout: 'Log out',
  },
};

const VISIBILITY_LABELS: Record<VisibilityScope, string> = {
  everyone: 'Tout le monde',
  contacts: 'Mes contacts',
  nobody: 'Personne',
};

const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'Mode clair',
  dark: 'Mode sombre',
  system: 'Système (auto)',
};

const ToggleRow: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, description, checked, disabled = false, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[#1B1530]/8 dark:border-[#ECE8F8]/10 last:border-b-0">
    <div className="min-w-0">
      <p className="text-sm font-medium text-[#1B1530] dark:text-[#F8F6FF]">{label}</p>
      {description && (
        <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 mt-0.5">{description}</p>
      )}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[#7C4DFF]' : 'bg-[#1B1530]/20 dark:bg-[#ECE8F8]/20'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-[#F8F6FF] transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

const VisibilitySelector: React.FC<{
  label: string;
  description?: string;
  value: VisibilityScope;
  disabled?: boolean;
  onChange: (val: VisibilityScope) => void;
}> = ({ label, description, value, disabled = false, onChange }) => (
  <div className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-2.5">
    <div>
      <p className="text-xs font-semibold text-[#7C4DFF]">{label}</p>
      {description && (
        <p className="text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 mt-0.5">
          {description}
        </p>
      )}
    </div>
    <div className="grid grid-cols-3 gap-2">
      {(['everyone', 'contacts', 'nobody'] as VisibilityScope[]).map((opt) => (
        <button
          key={opt}
          type="button"
          disabled={disabled}
          onClick={() => onChange(opt)}
          className={`py-2 px-2.5 rounded-2xl text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
            value === opt
              ? 'bg-[#7C4DFF] text-[#F8F6FF]'
              : 'bg-[#F8F6FF] dark:bg-[#1B1530] text-[#1B1530] dark:text-[#F8F6FF]'
          }`}
        >
          {VISIBILITY_LABELS[opt]}
        </button>
      ))}
    </div>
  </div>
);

export const SettingsListView: React.FC<{
  currentUser: UserProfile;
  settings: UserSettings;
  activeSubpage: SettingsSubpage;
  onNavigate: (page: SettingsSubpage) => void;
  onLogout?: () => Promise<void> | void;
}> = ({ currentUser, settings, activeSubpage, onNavigate, onLogout }) => {
  const quietNow = isQuietHoursActive(settings.dodo);
  const t = SETTINGS_COPY[settings.language] ?? SETTINGS_COPY.fr;

  const items: {
    id: SettingsSubpage;
    label: string;
    subtitle: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }[] = [
    {
      id: 'profile',
      label: t.profile,
      subtitle: `@${currentUser.username} · ${currentUser.city}`,
      Icon: User,
    },
    {
      id: 'qr_code',
      label: t.qrCode,
      subtitle: 'Partager mon @ sans numéro',
      Icon: QrCode,
    },
    {
      id: 'dodo',
      label: t.dodo,
      subtitle: settings.dodo.enabled
        ? `${settings.dodo.startTime} – ${settings.dodo.endTime}`
        : 'Désactivé',
      Icon: MoonStar,
      badge: quietNow ? 'Actif' : undefined,
    },
    {
      id: 'data_saver',
      label: t.dataSaver,
      subtitle: settings.dataSaver.enabled
        ? settings.dataSaver.dailyDataLimitMb
          ? `Limite ${settings.dataSaver.dailyDataLimitMb} Mo/j`
          : 'Compression activée'
        : 'Standard',
      Icon: Wifi,
      badge: settings.dataSaver.enabled ? 'Éco' : undefined,
    },
    {
      id: 'locked_chats',
      label: t.lockedChats,
      subtitle: 'Code PIN & coffre confidentiel',
      Icon: Lock,
    },
    {
      id: 'privacy',
      label: t.privacy,
      subtitle: 'Confirmations de lecture, comptes bloqués',
      Icon: Shield,
    },
    {
      id: 'visibility',
      label: t.visibility,
      subtitle: 'Présence, dernière vue, photo, @username',
      Icon: Eye,
    },
    {
      id: 'notifications',
      label: t.notifications,
      subtitle: 'Sons, vibrations, aperçus',
      Icon: Bell,
    },
    {
      id: 'appearance',
      label: t.appearance,
      subtitle: THEME_LABELS[settings.theme],
      Icon: Palette,
    },
    {
      id: 'language',
      label: t.language,
      subtitle:
        settings.language === 'fr'
          ? 'Français'
          : settings.language === 'ln'
          ? 'Lingala'
          : settings.language === 'sw'
          ? 'Kiswahili'
          : 'English',
      Icon: Globe,
    },
    {
      id: 'about',
      label: t.about,
      subtitle: 'Cayo Nexus Corp · AI DAY 2026',
      Icon: Info,
    },
  ];

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <h1 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
          {t.header}
        </h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-28 space-y-4">
        {/* Profile Header Card */}
        <div className="flex items-center justify-between gap-3 p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="flex items-center gap-3.5 min-w-0 text-left flex-1 cursor-pointer"
          >
            <QIAvatar
              initials={currentUser.initials}
              styleId={currentUser.avatarStyle}
              avatarUrl={currentUser.avatarUrl}
              alt={currentUser.displayName}
              size="lg"
              isOnline={settings.privacy.onlineVisibility !== 'nobody'}
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-base text-[#1B1530] dark:text-[#F8F6FF] truncate">
                {currentUser.displayName}
              </p>
              <p className="text-xs font-semibold text-[#7C4DFF]">@{currentUser.username}</p>
              <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65 truncate mt-0.5">
                {currentUser.bio}
              </p>
            </div>
          </button>
          <QIIconButton
            label="Afficher mon QR code"
            variant="primary"
            size="md"
            onClick={() => onNavigate('qr_code')}
          >
            <QrCode className="w-4 h-4" />
          </QIIconButton>
        </div>

        {/* Settings Navigation List */}
        <div className="space-y-1">
          {items.map(({ id, label, subtitle, Icon, badge }) => {
            const active = activeSubpage === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`w-full flex items-center gap-3.5 px-3.5 py-3 rounded-2xl text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#7C4DFF]/12 dark:bg-[#7C4DFF]/20'
                    : 'hover:bg-[#ECE8F8]/70 dark:hover:bg-[#ECE8F8]/8'
                }`}
              >
                <span className="w-10 h-10 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#7C4DFF] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF] truncate">
                    {label}
                  </p>
                  <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                    {subtitle}
                  </p>
                </div>
                {badge && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#2EE6C5] text-[#1B1530]">
                    {badge}
                  </span>
                )}
                <ChevronRight className="w-4 h-4 text-[#1B1530]/40 dark:text-[#F8F6FF]/40 shrink-0" />
              </button>
            );
          })}
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={() => void onLogout()}
            className="w-full flex items-center justify-center gap-2 min-h-[46px] rounded-2xl bg-[#FF4F9A]/14 text-[#FF4F9A] font-display font-semibold text-sm hover:bg-[#FF4F9A]/22 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.logout}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export const SettingsDetailView: React.FC<SettingsScreensProps> = ({
  subpage,
  onNavigate,
  currentUser,
  contacts,
  lockedConversations,
  settings,
  onUpdateProfile,
  onUploadAvatar,
  onRemoveAvatar,
  onUpdateSettings,
  onUnblockContact,
  onToggleLockConversation,
  onLogout,
  onResetDemo,
  onShowToast,
  onOpenStatusPrivacyModal,
}) => {
  const [editName, setEditName] = useState(currentUser.displayName);
  const [editBio, setEditBio] = useState(currentUser.bio);
  const [editCity, setEditCity] = useState(currentUser.city);
  const [editAvatar, setEditAvatar] = useState<AvatarStyleId>(currentUser.avatarStyle);
  const [editDiscoverability, setEditDiscoverability] = useState<VisibilityScope>(
    currentUser.discoverability ?? 'everyone'
  );
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarSelectionSeqRef = useRef(0);
  const uploadInFlightRef = useRef(false);
  const [pendingAvatar, setPendingAvatar] = useState<{
    file: File;
    previewUrl: string;
    bytes?: ArrayBuffer;
  } | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isRemovingAvatar, setIsRemovingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [confirmDeleteAvatarOpen, setConfirmDeleteAvatarOpen] = useState(false);

  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [customDataLimitDraft, setCustomDataLimitDraft] = useState(
    settings.dataSaver.dailyDataLimitMb ? String(settings.dataSaver.dailyDataLimitMb) : ''
  );
  const [pinDraft, setPinDraft] = useState(settings.lockPin);

  // Sync draft form fields when navigating to edit_profile or when user changes
  useEffect(() => {
    if (subpage !== 'edit_profile') {
      setEditName(currentUser.displayName);
      setEditBio(currentUser.bio);
      setEditCity(currentUser.city);
      setEditAvatar(currentUser.avatarStyle);
      setEditDiscoverability(currentUser.discoverability ?? 'everyone');
      setProfileSaveError('');
      setAvatarError('');
    }
  }, [
    subpage,
    currentUser.id,
    currentUser.displayName,
    currentUser.bio,
    currentUser.city,
    currentUser.avatarStyle,
    currentUser.discoverability,
  ]);

  // Clear inline settings errors when changing subpage & keep custom data limit synced
  useEffect(() => {
    setSettingsError('');
    setCustomDataLimitDraft(
      settings.dataSaver.dailyDataLimitMb ? String(settings.dataSaver.dailyDataLimitMb) : ''
    );
  }, [subpage, settings.dataSaver.dailyDataLimitMb]);

  // Clean up object URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      if (pendingAvatar?.previewUrl) {
        URL.revokeObjectURL(pendingAvatar.previewUrl);
      }
    };
  }, [pendingAvatar]);

  const clearPendingAvatar = () => {
    avatarSelectionSeqRef.current += 1;
    if (pendingAvatar?.previewUrl) {
      URL.revokeObjectURL(pendingAvatar.previewUrl);
    }
    setPendingAvatar(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSelectAvatarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAvatarError('');
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateAvatarFile(file);
    if (!validation.valid) {
      setAvatarError(validation.error ?? 'Fichier image invalide.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (pendingAvatar?.previewUrl) {
      URL.revokeObjectURL(pendingAvatar.previewUrl);
    }
    const seq = ++avatarSelectionSeqRef.current;
    const previewUrl = URL.createObjectURL(file);
    setPendingAvatar({ file, previewUrl });

    if (typeof file.arrayBuffer === 'function') {
      void file
        .arrayBuffer()
        .then((bytes) => {
          if (avatarSelectionSeqRef.current !== seq) return;
          setPendingAvatar((curr) => (curr && curr.file === file ? { ...curr, bytes } : curr));
        })
        .catch(() => {
          // Will be handled cleanly with explicit error if upload is attempted
        });
    }
  };

  const handleUploadPendingAvatar = async (): Promise<boolean> => {
    if (!pendingAvatar) return true;
    if (uploadInFlightRef.current) return false;
    uploadInFlightRef.current = true;
    setAvatarError('');
    setIsUploadingAvatar(true);
    try {
      const res = await onUploadAvatar(pendingAvatar.file, pendingAvatar.bytes);
      if (!res.ok) {
        setAvatarError(res.error ?? 'Échec du téléversement de la photo.');
        return false;
      }
      clearPendingAvatar();
      onShowToast('Photo de profil enregistrée dans Supabase.');
      return true;
    } finally {
      uploadInFlightRef.current = false;
      setIsUploadingAvatar(false);
    }
  };

  const handleConfirmRemoveAvatar = async () => {
    setAvatarError('');
    setIsRemovingAvatar(true);
    const res = await onRemoveAvatar();
    setIsRemovingAvatar(false);
    if (!res.ok) {
      setAvatarError(res.error ?? 'Impossible de supprimer la photo.');
      setConfirmDeleteAvatarOpen(false);
      return;
    }
    clearPendingAvatar();
    setConfirmDeleteAvatarOpen(false);
    onShowToast('Photo de profil supprimée.', 'info');
  };

  const applySettingsUpdate = async (
    updater: (prev: UserSettings) => UserSettings,
    successToast?: string
  ): Promise<boolean> => {
    setSettingsError('');
    setIsSavingSettings(true);
    const res = await onUpdateSettings(updater);
    setIsSavingSettings(false);
    if (!res.ok) {
      setSettingsError(res.error ?? 'Impossible de sauvegarder sur Supabase.');
      return false;
    }
    if (successToast) {
      onShowToast(successToast);
    }
    return true;
  };

  const qrMatrix = useMemo(
    () => generateDeterministicQrMatrix(`quidibi:@${currentUser.username}`),
    [currentUser.username]
  );

  const blockedUsers = contacts.filter((c) => c.isBlocked);
  const t = SETTINGS_COPY[settings.language] ?? SETTINGS_COPY.fr;

  const TITLES: Record<SettingsSubpage, string> = {
    main: t.header,
    profile: t.profile,
    edit_profile: 'Modifier le profil',
    qr_code: t.qrCode,
    privacy: t.privacy,
    visibility: t.visibility,
    notifications: t.notifications,
    dodo: t.dodo,
    data_saver: t.dataSaver,
    locked_chats: t.lockedChats,
    appearance: t.appearance,
    language: t.language,
    about: t.about,
  };

  const dodoActiveNow = isQuietHoursActive(settings.dodo);

  return (
    <div className="flex flex-col h-full bg-[#F8F6FF] dark:bg-[#1B1530]">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
        <div className="flex items-center gap-3 min-w-0">
          <QIIconButton
            label="Retour aux paramètres"
            variant="surface"
            size="sm"
            onClick={() => onNavigate(subpage === 'edit_profile' ? 'profile' : 'main')}
          >
            <ArrowLeft className="w-4 h-4" />
          </QIIconButton>
          <h2 className="font-display font-bold text-base text-[#1B1530] dark:text-[#F8F6FF] truncate">
            {TITLES[subpage]}
          </h2>
        </div>
        {isSavingSettings && (
          <span className="text-[11px] font-medium text-[#7C4DFF] shrink-0">
            Synchronisation…
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5 pb-28 max-w-xl mx-auto w-full space-y-5">
        {settingsError && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-[#FF4F9A]/12 border border-[#FF4F9A]/30 text-xs font-medium text-[#FF4F9A]"
          >
            {settingsError}
          </div>
        )}

        {/* 29. Mon profil */}
        {subpage === 'profile' && (
          <div className="space-y-5">
            <div className="flex flex-col items-center text-center gap-3 p-6 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
              <QIAvatar
                initials={currentUser.initials}
                styleId={currentUser.avatarStyle}
                avatarUrl={currentUser.avatarUrl}
                alt={currentUser.displayName}
                size="xl"
                isOnline={settings.privacy.onlineVisibility !== 'nobody'}
              />
              <div>
                <h3 className="font-display text-xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  {currentUser.displayName}
                </h3>
                <p className="text-sm font-semibold text-[#7C4DFF]">@{currentUser.username}</p>
                <p className="text-xs text-[#1B1530]/75 dark:text-[#F8F6FF]/75 mt-1.5">
                  {currentUser.bio || 'Aucune bio renseignée'}
                </p>
                <p className="text-xs text-[#1B1530]/55 dark:text-[#F8F6FF]/55 mt-1">
                  {currentUser.city} · Découvrable par :{' '}
                  {VISIBILITY_LABELS[currentUser.discoverability ?? 'everyone']}
                </p>
                <p className="text-[11px] text-[#1B1530]/45 dark:text-[#F8F6FF]/45 mt-1 font-mono break-all">
                  ID : {currentUser.id}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <QIButton
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setEditName(currentUser.displayName);
                    setEditBio(currentUser.bio);
                    setEditCity(currentUser.city);
                    setEditAvatar(currentUser.avatarStyle);
                    setEditDiscoverability(currentUser.discoverability ?? 'everyone');
                    setProfileSaveError('');
                    setAvatarError('');
                    clearPendingAvatar();
                    onNavigate('edit_profile');
                  }}
                >
                  Modifier le profil
                </QIButton>
                <QIButton
                  variant="turquoise"
                  size="md"
                  leftIcon={<QrCode className="w-4 h-4" />}
                  onClick={() => onNavigate('qr_code')}
                >
                  Mon QR code
                </QIButton>
              </div>
            </div>

            {onLogout && (
              <QIButton
                variant="secondary"
                size="md"
                fullWidth
                leftIcon={<LogOut className="w-4 h-4 text-[#FF4F9A]" />}
                className="text-[#FF4F9A]"
                onClick={() => void onLogout()}
              >
                Se déconnecter en toute sécurité
              </QIButton>
            )}
          </div>
        )}

        {/* 30. Modification du profil */}
        {subpage === 'edit_profile' && (
          <div className="space-y-4">
            {/* Avatar Photo Picker + Preview + Delete */}
            <div className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 flex flex-col items-center gap-3 text-center">
              <QIAvatar
                initials={currentUser.initials}
                styleId={editAvatar}
                avatarUrl={pendingAvatar?.previewUrl ?? currentUser.avatarUrl}
                alt={currentUser.displayName}
                size="xl"
              />

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                aria-label="Choisir une photo de profil"
                onChange={handleSelectAvatarFile}
                className="sr-only"
              />

              <div className="flex flex-wrap items-center justify-center gap-2">
                <QIButton
                  variant="secondary"
                  size="sm"
                  disabled={isUploadingAvatar || isSavingProfile || isRemovingAvatar}
                  leftIcon={<Camera className="w-4 h-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {currentUser.avatarPath || pendingAvatar
                    ? 'Changer la photo'
                    : 'Choisir une photo'}
                </QIButton>

                {pendingAvatar && (
                  <>
                    <QIButton
                      variant="primary"
                      size="sm"
                      disabled={isUploadingAvatar || isSavingProfile}
                      leftIcon={<Upload className="w-4 h-4" />}
                      onClick={() => void handleUploadPendingAvatar()}
                    >
                      {isUploadingAvatar ? 'Envoi…' : 'Téléverser'}
                    </QIButton>
                    <QIButton
                      variant="ghost"
                      size="sm"
                      disabled={isUploadingAvatar || isSavingProfile}
                      onClick={clearPendingAvatar}
                    >
                      Annuler l’aperçu
                    </QIButton>
                  </>
                )}

                {!pendingAvatar && currentUser.avatarPath && (
                  <QIButton
                    variant="ghost"
                    size="sm"
                    disabled={isUploadingAvatar || isSavingProfile || isRemovingAvatar}
                    leftIcon={<Trash2 className="w-4 h-4 text-[#FF4F9A]" />}
                    className="text-[#FF4F9A]"
                    onClick={() => setConfirmDeleteAvatarOpen(true)}
                  >
                    Supprimer la photo
                  </QIButton>
                )}
              </div>

              {pendingAvatar ? (
                <p className="text-[11px] text-[#7C4DFF] font-medium">
                  Aperçu prêt ({pendingAvatar.file.name}) · Clique sur « Téléverser » ou
                  enregistre ton profil.
                </p>
              ) : (
                <p className="text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
                  JPEG, PNG ou WebP · Maximum 5 Mo · Stockage privé chiffré
                </p>
              )}

              {avatarError && (
                <p role="alert" className="text-xs text-[#FF4F9A] font-medium">
                  {avatarError}
                </p>
              )}
            </div>

            {/* Avatar geometric fallback style */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#1B1530]/75 dark:text-[#F8F6FF]/75 px-1">
                Style d’avatar géométrique (si aucune photo)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['orbit', 'wave', 'prism', 'pulse', 'horizon', 'grid'] as AvatarStyleId[]).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEditAvatar(st)}
                      className={`p-2 rounded-2xl border text-xs font-medium flex flex-col items-center gap-1.5 cursor-pointer ${
                        editAvatar === st
                          ? 'border-[#7C4DFF] bg-[#7C4DFF]/12'
                          : 'border-transparent bg-[#ECE8F8] dark:bg-[#ECE8F8]/10'
                      }`}
                    >
                      <QIAvatar initials={currentUser.initials} styleId={st} size="sm" />
                      <span className="capitalize">{st}</span>
                    </button>
                  )
                )}
              </div>
            </div>

            <QITextField
              label="Nom d’utilisateur (@username)"
              value={`@${currentUser.username}`}
              disabled
              readOnly
              helperText="Identifiant unique en lecture seule (non modifiable)."
            />

            <QITextField
              label="Nom affiché"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            <QITextField
              label="Ville"
              value={editCity}
              onChange={(e) => setEditCity(e.target.value)}
            />
            <QITextField
              label="Bio"
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
            />

            <VisibilitySelector
              label="Découvrabilité du profil"
              description="Qui peut te trouver et voir ton profil public par @username"
              value={editDiscoverability}
              disabled={isSavingProfile}
              onChange={setEditDiscoverability}
            />

            {profileSaveError && (
              <p role="alert" className="text-xs text-[#FF4F9A] font-medium px-1">
                {profileSaveError}
              </p>
            )}

            <QIButton
              variant="primary"
              size="lg"
              fullWidth
              disabled={isSavingProfile || isUploadingAvatar}
              leftIcon={<Check className="w-4 h-4" />}
              onClick={async () => {
                setProfileSaveError('');
                if (!editName.trim()) {
                  setProfileSaveError('Le nom affiché ne peut pas être vide.');
                  return;
                }
                setIsSavingProfile(true);

                if (pendingAvatar) {
                  const uploaded = await handleUploadPendingAvatar();
                  if (!uploaded) {
                    setIsSavingProfile(false);
                    return;
                  }
                }

                const initials =
                  editName
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean)
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase() || currentUser.initials;

                const res = await onUpdateProfile({
                  displayName: editName.trim(),
                  bio: editBio.trim(),
                  city: editCity.trim() || currentUser.city,
                  avatarStyle: editAvatar,
                  discoverability: editDiscoverability,
                  initials,
                });

                setIsSavingProfile(false);
                if (!res.ok) {
                  setProfileSaveError(res.error ?? 'Échec de mise à jour du profil.');
                  return;
                }
                onShowToast('Profil synchronisé avec Supabase.');
                onNavigate('profile');
              }}
            >
              {isSavingProfile ? 'Enregistrement…' : 'Enregistrer les modifications'}
            </QIButton>
          </div>
        )}

        {/* 31. Mon QR code */}
        {subpage === 'qr_code' && (
          <div className="flex flex-col items-center text-center gap-5">
            <div className="w-full max-w-xs p-6 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 flex flex-col items-center gap-4">
              <QIAvatar
                initials={currentUser.initials}
                styleId={currentUser.avatarStyle}
                avatarUrl={currentUser.avatarUrl}
                alt={currentUser.displayName}
                size="lg"
              />
              <div>
                <h3 className="font-display font-bold text-lg text-[#1B1530] dark:text-[#F8F6FF]">
                  {currentUser.displayName}
                </h3>
                <p className="text-sm font-semibold text-[#7C4DFF]">@{currentUser.username}</p>
              </div>

              <div className="p-4 rounded-2xl bg-[#F8F6FF] border border-[#7C4DFF]/20">
                <svg
                  width="180"
                  height="180"
                  viewBox="0 0 21 21"
                  role="img"
                  aria-label={`QR code de @${currentUser.username}`}
                >
                  {qrMatrix.map((row, r) =>
                    row.map((filled, c) =>
                      filled ? (
                        <rect
                          key={`${r}-${c}`}
                          x={c}
                          y={r}
                          width="1"
                          height="1"
                          rx="0.22"
                          fill="#1B1530"
                        />
                      ) : null
                    )
                  )}
                </svg>
              </div>

              <p className="text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65">
                Scanne ce code pour discuter avec moi sans numéro de téléphone.
              </p>
            </div>

            <QIButton
              variant="primary"
              size="md"
              leftIcon={<Copy className="w-4 h-4" />}
              onClick={() => {
                navigator.clipboard
                  ?.writeText(`https://quidibi.app/@${currentUser.username}`)
                  .catch(() => {});
                onShowToast(`Lien @${currentUser.username} copié !`);
              }}
            >
              Copier mon lien @
            </QIButton>
          </div>
        )}

        {/* 32. Confidentialité */}
        {subpage === 'privacy' && (
          <div className="space-y-5">
            <div className="rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 px-4 py-1">
              <ToggleRow
                label="Confirmations de lecture"
                description="Afficher la double coche turquoise quand tu lis un message"
                checked={settings.privacy.readReceipts}
                disabled={isSavingSettings}
                onChange={(val) =>
                  void applySettingsUpdate(
                    (prev) => ({
                      ...prev,
                      privacy: { ...prev.privacy, readReceipts: val },
                    }),
                    'Confirmation de lecture enregistrée.'
                  )
                }
              />
              <ToggleRow
                label="Filtrer les inconnus en Demandes"
                description="Préférence locale : les nouveaux @ passent par Demandes"
                checked={settings.privacy.messageRequestsEnabled}
                onChange={(val) =>
                  void applySettingsUpdate((prev) => ({
                    ...prev,
                    privacy: { ...prev.privacy, messageRequestsEnabled: val },
                  }))
                }
              />
            </div>

            <div className="space-y-2">
              <h3 className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
                Utilisateurs bloqués ({blockedUsers.length})
              </h3>
              {blockedUsers.length === 0 ? (
                <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 p-4 rounded-2xl bg-[#ECE8F8]/60 dark:bg-[#ECE8F8]/8">
                  Aucun compte bloqué.
                </p>
              ) : (
                blockedUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10"
                  >
                    <span className="text-sm font-medium">@{u.username}</span>
                    <QIButton variant="secondary" size="sm" onClick={() => onUnblockContact(u.id)}>
                      Débloquer
                    </QIButton>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 33. Paramètres de visibilité */}
        {subpage === 'visibility' && (
          <div className="space-y-4">
            <VisibilitySelector
              label="Découvrabilité du profil (@username)"
              description="Contrôle la visibilité de ton profil dans la recherche"
              value={currentUser.discoverability ?? 'everyone'}
              disabled={isSavingSettings}
              onChange={(val) => {
                void (async () => {
                  setSettingsError('');
                  setIsSavingSettings(true);
                  const res = await onUpdateProfile({ discoverability: val });
                  setIsSavingSettings(false);
                  if (!res.ok) {
                    setSettingsError(res.error ?? 'Échec de mise à jour de découvrabilité.');
                    return;
                  }
                  onShowToast('Découvrabilité mise à jour.');
                })();
              }}
            />

            <VisibilitySelector
              label="Présence en ligne"
              description="Qui voit lorsque tu es connecté(e) en temps réel"
              value={settings.privacy.onlineVisibility}
              disabled={isSavingSettings}
              onChange={(val) =>
                void applySettingsUpdate(
                  (prev) => ({
                    ...prev,
                    privacy: {
                      ...prev.privacy,
                      onlineVisibility: val,
                      showOnlineStatus: val !== 'nobody',
                    },
                  }),
                  'Visibilité en ligne enregistrée.'
                )
              }
            />

            <VisibilitySelector
              label="Dernière connexion"
              description="Qui voit l’heure de ta dernière activité"
              value={settings.privacy.lastSeenVisibility}
              disabled={isSavingSettings}
              onChange={(val) =>
                void applySettingsUpdate(
                  (prev) => ({
                    ...prev,
                    privacy: { ...prev.privacy, lastSeenVisibility: val },
                  }),
                  'Dernière connexion enregistrée.'
                )
              }
            />

            <VisibilitySelector
              label="Photo de profil"
              description="Qui peut afficher ta photo de profil"
              value={settings.privacy.profilePhotoVisibility}
              disabled={isSavingSettings}
              onChange={(val) =>
                void applySettingsUpdate(
                  (prev) => ({
                    ...prev,
                    privacy: { ...prev.privacy, profilePhotoVisibility: val },
                  }),
                  'Visibilité de la photo enregistrée.'
                )
              }
            />

            <div className="rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 px-4 py-1">
              <ToggleRow
                label="Découvrabilité par numéro de téléphone"
                description="Désactivée par défaut sur QUID IBI : priorité à ton @username"
                checked={settings.privacy.phoneDiscoverability}
                disabled={isSavingSettings}
                onChange={(val) =>
                  void applySettingsUpdate(
                    (prev) => ({
                      ...prev,
                      privacy: { ...prev.privacy, phoneDiscoverability: val },
                    }),
                    'Préférence de découverte enregistrée.'
                  )
                }
              />
            </div>

            <div className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#7C4DFF]">
                    Confidentialité des statuts 24h
                  </p>
                  <p className="text-[11px] text-[#1B1530]/65 dark:text-[#F8F6FF]/65 mt-0.5">
                    {settings.privacy.statusAudience === 'everyone'
                      ? 'Tout le monde (hors utilisateurs bloqués)'
                      : settings.privacy.statusAudience === 'contacts'
                      ? 'Mes contacts acceptés'
                      : settings.privacy.statusAudience === 'contacts_except'
                      ? `Mes contacts sauf (${settings.privacy.statusExcludedUserIds?.length ?? 0} exclus)`
                      : `Partager uniquement avec (${settings.privacy.statusAllowedUserIds?.length ?? 0} autorisés)`}
                    {' · '}
                    {settings.privacy.statusViewsVisibility === 'public'
                      ? 'Vues publiques'
                      : 'Vues privées'}
                  </p>
                </div>
                {onOpenStatusPrivacyModal && (
                  <button
                    type="button"
                    onClick={onOpenStatusPrivacyModal}
                    className="px-3 py-1.5 rounded-full bg-[#7C4DFF] text-[#F8F6FF] text-xs font-semibold cursor-pointer"
                  >
                    Configurer
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['everyone', 'contacts', 'contacts_except', 'custom'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      if (
                        opt === 'custom' &&
                        (settings.privacy.statusAllowedUserIds?.length ?? 0) === 0 &&
                        onOpenStatusPrivacyModal
                      ) {
                        onOpenStatusPrivacyModal();
                        return;
                      }
                      void applySettingsUpdate((prev) => ({
                        ...prev,
                        privacy: { ...prev.privacy, statusAudience: opt, statusVisibility: opt },
                      }));
                    }}
                    className={`py-2 px-2 rounded-full text-[11px] font-medium cursor-pointer truncate ${
                      (settings.privacy.statusAudience ?? 'contacts') === opt
                        ? 'bg-[#7C4DFF] text-[#F8F6FF]'
                        : 'bg-[#F8F6FF] dark:bg-[#1B1530] text-[#1B1530] dark:text-[#F8F6FF]'
                    }`}
                  >
                    {opt === 'everyone'
                      ? 'Tout le monde'
                      : opt === 'contacts'
                      ? 'Contacts'
                      : opt === 'contacts_except'
                      ? 'Sauf…'
                      : 'Uniquement…'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 34. Notifications */}
        {subpage === 'notifications' && (
          <div className="rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 px-4 py-1">
            <ToggleRow
              label="Sons des messages"
              checked={settings.notifications.sounds}
              onChange={(val) =>
                void applySettingsUpdate((prev) => ({
                  ...prev,
                  notifications: { ...prev.notifications, sounds: val },
                }))
              }
            />
            <ToggleRow
              label="Vibrations Android"
              checked={settings.notifications.vibration}
              onChange={(val) =>
                void applySettingsUpdate((prev) => ({
                  ...prev,
                  notifications: { ...prev.notifications, vibration: val },
                }))
              }
            />
            <ToggleRow
              label="Aperçu du texte sur l’écran verrouillé"
              checked={settings.notifications.messagePreviews}
              onChange={(val) =>
                void applySettingsUpdate((prev) => ({
                  ...prev,
                  notifications: { ...prev.notifications, messagePreviews: val },
                }))
              }
            />
            <ToggleRow
              label="Alertes de groupes"
              checked={settings.notifications.groupAlerts}
              onChange={(val) =>
                void applySettingsUpdate((prev) => ({
                  ...prev,
                  notifications: { ...prev.notifications, groupAlerts: val },
                }))
              }
            />
          </div>
        )}

        {/* 35. Mode Dodo */}
        {subpage === 'dodo' && (
          <div className="space-y-4">
            <div className="p-5 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#7C4DFF]">
                  <MoonStar className="w-5 h-5" />
                  <h3 className="font-display font-bold text-base">Mode Dodo</h3>
                </div>
                {dodoActiveNow && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#2EE6C5] text-[#1B1530]">
                    Actif maintenant
                  </span>
                )}
              </div>
              <p className="text-xs text-[#1B1530]/70 dark:text-[#F8F6FF]/70 leading-relaxed">
                Met automatiquement tes notifications en silence pendant ta plage horaire (y compris
                les plages traversant minuit, par ex. 22:00 – 07:00).
              </p>
            </div>

            <div className="rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 px-4 py-1">
              <ToggleRow
                label="Activer le Mode Dodo"
                checked={settings.dodo.enabled}
                disabled={isSavingSettings}
                onChange={(val) =>
                  void applySettingsUpdate(
                    (prev) => ({
                      ...prev,
                      dodo: { ...prev.dodo, enabled: val },
                    }),
                    val ? 'Mode Dodo activé.' : 'Mode Dodo désactivé.'
                  )
                }
              />
              <ToggleRow
                label="Autoriser les contacts favoris (local)"
                checked={settings.dodo.allowFavorites}
                onChange={(val) =>
                  void applySettingsUpdate((prev) => ({
                    ...prev,
                    dodo: { ...prev.dodo, allowFavorites: val },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <QITextField
                label="Début"
                type="time"
                value={settings.dodo.startTime}
                disabled={isSavingSettings}
                onChange={(e) => {
                  const nextTime = e.target.value;
                  if (!/^\d{2}:\d{2}$/.test(nextTime)) return;
                  void applySettingsUpdate(
                    (prev) => ({
                      ...prev,
                      dodo: { ...prev.dodo, startTime: nextTime },
                    }),
                    'Heure de début enregistrée.'
                  );
                }}
              />
              <QITextField
                label="Fin"
                type="time"
                value={settings.dodo.endTime}
                disabled={isSavingSettings}
                onChange={(e) => {
                  const nextTime = e.target.value;
                  if (!/^\d{2}:\d{2}$/.test(nextTime)) return;
                  void applySettingsUpdate(
                    (prev) => ({
                      ...prev,
                      dodo: { ...prev.dodo, endTime: nextTime },
                    }),
                    'Heure de fin enregistrée.'
                  );
                }}
              />
            </div>
          </div>
        )}

        {/* 36. Économie de données */}
        {subpage === 'data_saver' && (
          <div className="space-y-4">
            <div className="rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 px-4 py-1">
              <ToggleRow
                label="Mode Économie de données"
                description="Optimise QUID IBI pour les forfaits mobiles limités"
                checked={settings.dataSaver.enabled}
                disabled={isSavingSettings}
                onChange={(val) =>
                  void applySettingsUpdate(
                    (prev) => ({
                      ...prev,
                      dataSaver: { ...prev.dataSaver, enabled: val },
                    }),
                    val ? 'Économie de données activée.' : 'Mode standard rétabli.'
                  )
                }
              />
              <ToggleRow
                label="Compresser les photos & vidéos"
                checked={settings.dataSaver.compressMedia}
                onChange={(val) =>
                  void applySettingsUpdate((prev) => ({
                    ...prev,
                    dataSaver: { ...prev.dataSaver, compressMedia: val },
                  }))
                }
              />
              <ToggleRow
                label="Téléchargement auto en Wi-Fi uniquement"
                checked={settings.dataSaver.autoDownloadWifiOnly}
                onChange={(val) =>
                  void applySettingsUpdate((prev) => ({
                    ...prev,
                    dataSaver: { ...prev.dataSaver, autoDownloadWifiOnly: val },
                  }))
                }
              />
              <ToggleRow
                label="Appels audio/vidéo basse consommation"
                checked={settings.dataSaver.lowDataCalls}
                onChange={(val) =>
                  void applySettingsUpdate((prev) => ({
                    ...prev,
                    dataSaver: { ...prev.dataSaver, lowDataCalls: val },
                  }))
                }
              />
            </div>

            <div className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#7C4DFF]">
                  Plafond quotidien de données (Mo / jour)
                </p>
                <p className="text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 mt-0.5">
                  Actuel :{' '}
                  {settings.dataSaver.dailyDataLimitMb
                    ? `${settings.dataSaver.dailyDataLimitMb} Mo`
                    : 'Illimité'}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Illimité', value: null },
                  { label: '50 Mo', value: 50 },
                  { label: '150 Mo', value: 150 },
                  { label: '500 Mo', value: 500 },
                ].map((preset) => {
                  const selected = settings.dataSaver.dailyDataLimitMb === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={isSavingSettings}
                      onClick={() =>
                        void applySettingsUpdate(
                          (prev) => ({
                            ...prev,
                            dataSaver: { ...prev.dataSaver, dailyDataLimitMb: preset.value },
                          }),
                          preset.value
                            ? `Limite quotidienne fixée à ${preset.value} Mo.`
                            : 'Limite quotidienne désactivée.'
                        )
                      }
                      className={`py-2 px-2 rounded-2xl text-xs font-medium cursor-pointer disabled:opacity-50 ${
                        selected
                          ? 'bg-[#7C4DFF] text-[#F8F6FF]'
                          : 'bg-[#F8F6FF] dark:bg-[#1B1530] text-[#1B1530] dark:text-[#F8F6FF]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-end gap-2 pt-1">
                <div className="flex-1">
                  <QITextField
                    label="Limite personnalisée (Mo)"
                    type="number"
                    min={10}
                    max={50000}
                    placeholder="Ex: 250"
                    value={customDataLimitDraft}
                    onChange={(e) => setCustomDataLimitDraft(e.target.value)}
                  />
                </div>
                <QIButton
                  variant="secondary"
                  size="md"
                  disabled={isSavingSettings}
                  onClick={() => {
                    const trimmed = customDataLimitDraft.trim();
                    if (!trimmed) {
                      void applySettingsUpdate(
                        (prev) => ({
                          ...prev,
                          dataSaver: { ...prev.dataSaver, dailyDataLimitMb: null },
                        }),
                        'Limite quotidienne désactivée.'
                      );
                      return;
                    }
                    const parsed = Number.parseInt(trimmed, 10);
                    if (!Number.isFinite(parsed) || parsed < 10 || parsed > 50000) {
                      setSettingsError('Entre une limite comprise entre 10 et 50 000 Mo.');
                      return;
                    }
                    void applySettingsUpdate(
                      (prev) => ({
                        ...prev,
                        dataSaver: { ...prev.dataSaver, dailyDataLimitMb: parsed },
                      }),
                      `Limite quotidienne fixée à ${parsed} Mo.`
                    );
                  }}
                >
                  Appliquer
                </QIButton>
              </div>
            </div>
          </div>
        )}

        {/* 37. Conversations verrouillées */}
        {subpage === 'locked_chats' && (
          <div className="space-y-5">
            <div className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-3">
              <QITextField
                label="Code PIN du coffre (4 chiffres · local)"
                value={pinDraft}
                maxLength={4}
                onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                helperText={`Code actuel : ${settings.lockPin}`}
              />
              <QIButton
                variant="primary"
                size="sm"
                onClick={() => {
                  if (pinDraft.length !== 4) {
                    onShowToast('Le PIN doit contenir 4 chiffres.', 'warning');
                    return;
                  }
                  void applySettingsUpdate(
                    (prev) => ({ ...prev, lockPin: pinDraft }),
                    'Code PIN local mis à jour.'
                  );
                }}
              >
                Mettre à jour le PIN
              </QIButton>
            </div>

            <div className="space-y-2">
              <h3 className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
                Discussions dans le coffre ({lockedConversations.length})
              </h3>
              {lockedConversations.length === 0 ? (
                <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60 p-4 rounded-2xl bg-[#ECE8F8]/60 dark:bg-[#ECE8F8]/8">
                  Aucune discussion verrouillée. Tu peux verrouiller une discussion depuis son menu
                  d’actions.
                </p>
              ) : (
                lockedConversations.map((conv) => (
                  <div
                    key={conv.id}
                    className="flex items-center justify-between p-3 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10"
                  >
                    <div className="flex items-center gap-3">
                      <QIAvatar initials={conv.initials} styleId={conv.avatarStyle} size="sm" />
                      <span className="font-display font-semibold text-sm">{conv.title}</span>
                    </div>
                    <QIButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onToggleLockConversation(conv.id)}
                    >
                      Déverrouiller
                    </QIButton>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 38. Apparence et thème */}
        {subpage === 'appearance' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                disabled={isSavingSettings}
                onClick={() =>
                  void applySettingsUpdate(
                    (prev) => ({ ...prev, theme: 'light' }),
                    'Mode clair activé.'
                  )
                }
                className={`p-4 rounded-3xl border-2 text-left cursor-pointer transition-all bg-[#F8F6FF] text-[#1B1530] ${
                  settings.theme === 'light'
                    ? 'border-[#7C4DFF]'
                    : 'border-[#1B1530]/12 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="w-6 h-6 rounded-full bg-[#ECE8F8] border border-[#7C4DFF]/30" />
                  {settings.theme === 'light' && <Check className="w-4 h-4 text-[#7C4DFF]" />}
                </div>
                <p className="font-display font-bold text-sm">Mode clair</p>
                <p className="text-xs opacity-65">Blanc cassé #F8F6FF</p>
              </button>

              <button
                type="button"
                disabled={isSavingSettings}
                onClick={() =>
                  void applySettingsUpdate(
                    (prev) => ({ ...prev, theme: 'dark' }),
                    'Mode sombre activé.'
                  )
                }
                className={`p-4 rounded-3xl border-2 text-left cursor-pointer transition-all bg-[#1B1530] text-[#F8F6FF] ${
                  settings.theme === 'dark'
                    ? 'border-[#2EE6C5]'
                    : 'border-[#ECE8F8]/15 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="w-6 h-6 rounded-full bg-[#7C4DFF]" />
                  {settings.theme === 'dark' && <Check className="w-4 h-4 text-[#2EE6C5]" />}
                </div>
                <p className="font-display font-bold text-sm">Mode sombre</p>
                <p className="text-xs opacity-70">Violet nuit #1B1530</p>
              </button>

              <button
                type="button"
                disabled={isSavingSettings}
                onClick={() =>
                  void applySettingsUpdate(
                    (prev) => ({ ...prev, theme: 'system' }),
                    'Thème système activé.'
                  )
                }
                className={`p-4 rounded-3xl border-2 text-left cursor-pointer transition-all bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#1B1530] dark:text-[#F8F6FF] ${
                  settings.theme === 'system'
                    ? 'border-[#7C4DFF]'
                    : 'border-transparent opacity-85'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <Laptop className="w-5 h-5 text-[#7C4DFF]" />
                  {settings.theme === 'system' && <Check className="w-4 h-4 text-[#7C4DFF]" />}
                </div>
                <p className="font-display font-bold text-sm">Système</p>
                <p className="text-xs opacity-70">Suit l’appareil (auto)</p>
              </button>
            </div>

            <div className="rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 px-4 py-1">
              <ToggleRow
                label="Réduire les animations (Android éco)"
                description="Allège les transitions ressort pour les appareils modestes"
                checked={settings.reduceMotion}
                onChange={(val) =>
                  void applySettingsUpdate((prev) => ({ ...prev, reduceMotion: val }))
                }
              />
            </div>
          </div>
        )}

        {/* 39. Langue */}
        {subpage === 'language' && (
          <div className="space-y-3">
            <div className="space-y-2">
              {(
                [
                  { id: 'fr', label: 'Français', native: 'Langue principale · RDC / Congo' },
                  { id: 'ln', label: 'Lingala', native: 'Mbote ! Tokosolola awa' },
                  { id: 'sw', label: 'Kiswahili', native: 'Karibu QUID IBI' },
                  { id: 'en', label: 'English', native: 'International' },
                ] as { id: AppLanguage; label: string; native: string }[]
              ).map((lang) => {
                const selected = settings.language === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    disabled={isSavingSettings}
                    onClick={() =>
                      void applySettingsUpdate(
                        (prev) => ({ ...prev, language: lang.id }),
                        `Langue sélectionnée : ${lang.label}`
                      )
                    }
                    className={`w-full flex items-center justify-between p-4 rounded-2xl border text-left cursor-pointer disabled:opacity-60 ${
                      selected
                        ? 'border-[#7C4DFF] bg-[#7C4DFF]/12'
                        : 'border-transparent bg-[#ECE8F8] dark:bg-[#ECE8F8]/10'
                    }`}
                  >
                    <div>
                      <p className="font-display font-semibold text-sm text-[#1B1530] dark:text-[#F8F6FF]">
                        {lang.label}
                      </p>
                      <p className="text-xs text-[#1B1530]/60 dark:text-[#F8F6FF]/60">
                        {lang.native}
                      </p>
                    </div>
                    {selected && <Check className="w-4 h-4 text-[#7C4DFF]" />}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 px-1">
              La préférence de langue est enregistrée sur Supabase et appliquée immédiatement aux
              onglets de navigation et aux intitulés principaux des paramètres.
            </p>
          </div>
        )}

        {/* 40. À propos de QUID IBI */}
        {subpage === 'about' && (
          <div className="space-y-5">
            <div className="p-6 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 text-center space-y-3">
              <div className="flex justify-center">
                <QILogo variant="color" size={64} />
              </div>
              <h3 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                QUID IBI
              </h3>
              <p className="text-sm font-medium text-[#7C4DFF]">
                « Qui est là ? C’est toi. On se parle, sans donner son numéro. »
              </p>
              <p className="text-xs text-[#1B1530]/70 dark:text-[#F8F6FF]/70">
                Créée par Cayo · Cayo Nexus Corp · Présentation AI DAY — 4 décembre 2026
              </p>
            </div>

            {/* 3 Logo Variants Showcase */}
            <div className="p-4 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-3">
              <p className="text-xs font-semibold text-[#7C4DFF]">
                Variantes officielles du symbole
              </p>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-2xl bg-[#F8F6FF] dark:bg-[#1B1530] flex flex-col items-center gap-2">
                  <QILogo variant="color" size={38} />
                  <span className="text-[11px] font-medium">Couleur</span>
                </div>
                <div className="p-3 rounded-2xl bg-[#F8F6FF] dark:bg-[#1B1530] flex flex-col items-center gap-2">
                  <QILogo variant="mono" size={38} />
                  <span className="text-[11px] font-medium">Monochrome</span>
                </div>
                <div className="p-3 rounded-2xl bg-[#F8F6FF] dark:bg-[#1B1530] flex flex-col items-center gap-2">
                  <QILogo variant="app-icon" size={38} />
                  <span className="text-[11px] font-medium">Icône App</span>
                </div>
              </div>
            </div>

            {/* Integration status */}
            <div className="p-4 rounded-3xl border border-[#7C4DFF]/25 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#7C4DFF]">
                <Sparkles className="w-4 h-4" />
                <span>Intégration Supabase — Priorité 2 active</span>
              </div>
              <p className="text-xs text-[#1B1530]/70 dark:text-[#F8F6FF]/70 leading-relaxed">
                L’authentification (@username), le profil complet, la photo privée (bucket
                quiibi-avatars) et les paramètres utilisateurs sont synchronisés avec Supabase. Les
                modules messagerie temps réel, appels WebRTC et statuts seront connectés aux étapes
                suivantes.
              </p>
            </div>

            <QIButton variant="secondary" size="md" fullWidth onClick={onResetDemo}>
              Réinitialiser les données de démonstration
            </QIButton>
          </div>
        )}
      </div>

      {/* Confirmation modal before deleting avatar photo */}
      <QIModal
        open={confirmDeleteAvatarOpen}
        onClose={() => {
          if (!isRemovingAvatar) setConfirmDeleteAvatarOpen(false);
        }}
        title="Supprimer ta photo de profil ?"
        subtitle="La photo sera supprimée du stockage privé et ton avatar géométrique prendra le relais."
        reduceMotion={settings.reduceMotion}
      >
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <QIButton
            variant="ghost"
            size="md"
            disabled={isRemovingAvatar}
            onClick={() => setConfirmDeleteAvatarOpen(false)}
          >
            Annuler
          </QIButton>
          <QIButton
            variant="accent"
            size="md"
            disabled={isRemovingAvatar}
            leftIcon={<Trash2 className="w-4 h-4" />}
            onClick={() => void handleConfirmRemoveAvatar()}
          >
            {isRemovingAvatar ? 'Suppression…' : 'Confirmer la suppression'}
          </QIButton>
        </div>
      </QIModal>
    </div>
  );
};
