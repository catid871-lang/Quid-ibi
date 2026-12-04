import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Check,
  Eye,
  EyeOff,
  Lock,
  MoonStar,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { AvatarStyleId, UserProfile } from '../types/quidibi';
import { validatePassword, validateUsername } from '../utils/quidibiLogic';
import { QIAvatar } from '../components/ui/QIAvatar';
import { QIButton } from '../components/ui/QIButton';
import { QIIconButton } from '../components/ui/QIIconButton';
import { QILogo } from '../components/ui/QILogo';
import { QITextField } from '../components/ui/QITextField';

export type AuthScreenStep =
  | 'splash'
  | 'welcome'
  | 'benefits'
  | 'login'
  | 'signup_handle'
  | 'signup_credentials'
  | 'signup_profile'
  | 'signup_avatar';

interface AuthFlowScreensProps {
  initialStep?: AuthScreenStep;
  existingProfile: UserProfile;
  reduceMotion: boolean;
  onRegister: (params: {
    username: string;
    password: string;
    displayName: string;
    bio: string;
    city: string;
    avatarStyle: AvatarStyleId;
  }) => Promise<void>;
  onLogin: (params: { username: string; password: string }) => Promise<void>;
}

const BENEFITS = [
  {
    id: 'handle',
    title: 'Ton @, pas ton numéro',
    description:
      'Partage ton identité QUID IBI librement. Ton numéro de téléphone reste privé pour toujours.',
    Icon: AtSign,
    accent: 'bg-[#7C4DFF] text-[#F8F6FF]',
  },
  {
    id: 'dodo',
    title: 'Mode Dodo intelligent',
    description:
      'Coupe le bruit la nuit selon tes horaires tout en laissant passer tes contacts essentiels.',
    Icon: MoonStar,
    accent: 'bg-[#FF4F9A] text-[#1B1530]',
  },
  {
    id: 'datasaver',
    title: 'Pensé pour tes données',
    description:
      'Mode économie de données intégré et interface ultra-légère pour chaque téléphone Android.',
    Icon: Wifi,
    accent: 'bg-[#2EE6C5] text-[#1B1530]',
  },
  {
    id: 'privacy',
    title: 'Statuts 24h & Discussions verrouillées',
    description:
      'Des histoires éphémères de 24 heures et un coffre PIN pour tes échanges confidentiels.',
    Icon: ShieldCheck,
    accent: 'bg-[#ECE8F8] text-[#1B1530]',
  },
];

const AVATAR_STYLES: { id: AvatarStyleId; label: string }[] = [
  { id: 'orbit', label: 'Orbite' },
  { id: 'wave', label: 'Onde' },
  { id: 'prism', label: 'Prisme' },
  { id: 'pulse', label: 'Pulsation' },
  { id: 'horizon', label: 'Horizon' },
  { id: 'grid', label: 'Trame' },
];

export const AuthFlowScreens: React.FC<AuthFlowScreensProps> = ({
  initialStep = 'splash',
  existingProfile,
  reduceMotion,
  onRegister,
  onLogin,
}) => {
  const [step, setStep] = useState<AuthScreenStep>(initialStep);
  const [benefitIdx, setBenefitIdx] = useState(0);

  // Signup & Login fields
  const [handleInput, setHandleInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState(existingProfile.city || 'Kinshasa');
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyleId>(
    existingProfile.avatarStyle || 'orbit'
  );
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (step !== 'splash') return;
    const timer = window.setTimeout(() => {
      setStep('welcome');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [step]);

  const handleCheck = validateUsername(handleInput);
  const passwordCheck = validatePassword(passwordInput);
  const computedInitials =
    displayName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || handleCheck.normalized.slice(0, 2).toUpperCase() || 'QI';

  const handleRegisterSubmit = async () => {
    setFormError('');
    setIsSubmitting(true);
    try {
      await onRegister({
        username: handleCheck.normalized,
        password: passwordInput,
        displayName: displayName.trim(),
        bio: bio.trim(),
        city: city.trim() || 'Kinshasa',
        avatarStyle,
      });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Impossible de créer le compte sur Supabase.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoginSubmit = async () => {
    if (!handleCheck.valid) {
      setFormError(handleCheck.error ?? 'Entre un @username valide.');
      return;
    }
    if (!passwordInput) {
      setFormError('Entre ton mot de passe.');
      return;
    }

    setFormError('');
    setIsSubmitting(true);
    try {
      await onLogin({
        username: handleCheck.normalized,
        password: passwordInput,
      });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Identifiant @username ou mot de passe incorrect.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // 1. Splash Screen animé
  if (step === 'splash') {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#F8F6FF] dark:bg-[#1B1530] px-6 text-center relative overflow-hidden">
        <motion.div
          initial={reduceMotion ? { opacity: 1 } : { scale: 0.94, opacity: 1 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 20 }}
          className="flex flex-col items-center"
        >
          <div className="relative mb-6">
            <motion.div
              animate={
                reduceMotion
                  ? {}
                  : { scale: [1, 1.12, 1], opacity: [0.35, 0.12, 0.35] }
              }
              transition={{ duration: 2, repeat: Infinity }}
              className="absolute -inset-4 rounded-full bg-[#7C4DFF]/25"
            />
            <QILogo variant="color" size={92} className="relative z-10" />
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#1B1530] dark:text-[#F8F6FF]">
            QUID IBI
          </h1>
          <p className="text-xs font-medium text-[#7C4DFF] mt-2">Cayo Nexus Corp</p>
        </motion.div>

        <button
          type="button"
          onClick={() => setStep('welcome')}
          className="mt-12 text-xs font-medium text-[#1B1530]/60 dark:text-[#F8F6FF]/60 hover:text-[#7C4DFF] cursor-pointer"
        >
          Continuer →
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#F8F6FF] dark:bg-[#1B1530] flex flex-col lg:grid lg:grid-cols-12">
      {/* Desktop Brand Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-12 bg-[#ECE8F8] dark:bg-[#ECE8F8]/6 border-r border-[#1B1530]/8 dark:border-[#ECE8F8]/10">
        <div className="flex items-center gap-3">
          <QILogo variant="color" size={40} />
          <span className="font-display text-xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
            QUID IBI
          </span>
        </div>

        <div className="max-w-md space-y-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#7C4DFF]">
            AI DAY · 4 Décembre 2026
          </p>
          <h2 className="font-display text-4xl font-bold leading-tight text-[#1B1530] dark:text-[#F8F6FF]">
            Qui est là ? C’est toi. On se parle, sans donner son numéro.
          </h2>
          <p className="text-sm text-[#1B1530]/70 dark:text-[#F8F6FF]/75 leading-relaxed">
            Une messagerie pensée à Kinshasa par Cayo pour la jeunesse africaine connectée :
            rapide sur tout Android, respectueuse de ton anonymat téléphonique, expressive dans
            chaque détail.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#1B1530]/65 dark:text-[#F8F6FF]/65">
          <QILogo variant="app-icon" size={28} />
          <span>Créée par Cayo · Cayo Nexus Corp</span>
        </div>
      </div>

      {/* Interactive Mobile/Auth Column */}
      <div className="lg:col-span-7 flex-1 flex flex-col justify-between px-6 py-8 max-w-md w-full mx-auto">
        {/* Top bar */}
        <div className="flex items-center justify-between min-h-[44px]">
          {step !== 'welcome' ? (
            <QIIconButton
              label="Retour"
              variant="surface"
              size="sm"
              disabled={isSubmitting}
              onClick={() => {
                setFormError('');
                if (step === 'benefits' || step === 'login' || step === 'signup_handle') {
                  setStep('welcome');
                } else if (step === 'signup_credentials') {
                  setStep('signup_handle');
                } else if (step === 'signup_profile') {
                  setStep('signup_credentials');
                } else if (step === 'signup_avatar') {
                  setStep('signup_profile');
                }
              }}
            >
              <ArrowLeft className="w-4 h-4" />
            </QIIconButton>
          ) : (
            <div className="flex items-center gap-2.5">
              <QILogo variant="color" size={34} />
              <span className="font-display font-bold text-lg text-[#1B1530] dark:text-[#F8F6FF] lg:hidden">
                QUID IBI
              </span>
            </div>
          )}

          {step !== 'login' && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setFormError('');
                setStep('login');
              }}
              className="text-xs font-semibold text-[#7C4DFF] hover:underline cursor-pointer px-2 py-1"
            >
              Se connecter
            </button>
          )}
        </div>

        {/* Step Content */}
        <div className="my-auto py-8">
          {/* 2. Écran de bienvenue */}
          {step === 'welcome' && (
            <div className="space-y-7">
              <div className="flex justify-center lg:justify-start">
                <div className="w-20 h-20 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 flex items-center justify-center">
                  <QILogo variant="color" size={56} />
                </div>
              </div>

              <div className="space-y-3 text-center lg:text-left">
                <h1 className="font-display text-3xl font-bold text-[#1B1530] dark:text-[#F8F6FF] leading-tight">
                  Qui est là ? C’est toi.
                </h1>
                <p className="text-base text-[#1B1530]/75 dark:text-[#F8F6FF]/80 leading-relaxed">
                  On se parle, sans donner son numéro. Ici, ton identité, c’est ton{' '}
                  <span className="font-display font-bold text-[#7C4DFF]">@username</span>.
                </p>
              </div>

              <div className="space-y-3 pt-2">
                <QIButton
                  variant="primary"
                  size="lg"
                  fullWidth
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                  onClick={() => {
                    setFormError('');
                    setStep('signup_handle');
                  }}
                >
                  Créer mon @username
                </QIButton>
                <QIButton
                  variant="secondary"
                  size="lg"
                  fullWidth
                  onClick={() => {
                    setFormError('');
                    setStep('login');
                  }}
                >
                  J’ai déjà un compte
                </QIButton>
                <QIButton
                  variant="ghost"
                  size="md"
                  fullWidth
                  onClick={() => setStep('benefits')}
                >
                  Découvrir les avantages de QUID IBI
                </QIButton>
              </div>
            </div>
          )}

          {/* 3. Présentation des avantages */}
          {step === 'benefits' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#7C4DFF]">
                  Avantage {benefitIdx + 1} sur {BENEFITS.length}
                </span>
                <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  Pourquoi QUID IBI ?
                </h2>
              </div>

              {(() => {
                const item = BENEFITS[benefitIdx];
                const Icon = item.Icon;
                return (
                  <div className="rounded-3xl p-6 bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 space-y-4">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center ${item.accent}`}
                    >
                      <Icon className="w-7 h-7" />
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#1B1530]/75 dark:text-[#F8F6FF]/75 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                );
              })()}

              <div className="flex items-center justify-center gap-2">
                {BENEFITS.map((b, idx) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-label={`Voir l'avantage ${idx + 1}`}
                    onClick={() => setBenefitIdx(idx)}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === benefitIdx
                        ? 'w-7 bg-[#7C4DFF]'
                        : 'w-2 bg-[#1B1530]/20 dark:bg-[#F8F6FF]/25'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-3">
                {benefitIdx < BENEFITS.length - 1 ? (
                  <QIButton
                    variant="primary"
                    size="lg"
                    fullWidth
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    onClick={() => setBenefitIdx((i) => i + 1)}
                  >
                    Suivant
                  </QIButton>
                ) : (
                  <QIButton
                    variant="accent"
                    size="lg"
                    fullWidth
                    onClick={() => {
                      setFormError('');
                      setStep('signup_handle');
                    }}
                  >
                    Créer mon @ maintenant
                  </QIButton>
                )}
              </div>
            </div>
          )}

          {/* 4/6. Création du nom d'utilisateur @username */}
          {step === 'signup_handle' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#7C4DFF]">Étape 1 / 4 · Identité</p>
                <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  Choisis ton @username
                </h2>
                <p className="text-sm text-[#1B1530]/70 dark:text-[#F8F6FF]/70">
                  Ici, ton identité, c’est ton @. Pas ton numéro.
                </p>
              </div>

              <QITextField
                label="Nom d’utilisateur public"
                prefixText="@"
                value={handleInput}
                onChange={(e) => {
                  setHandleInput(e.target.value);
                  setFormError('');
                }}
                placeholder="ex. cayo_kin"
                autoComplete="username"
                error={formError || (!handleCheck.valid && handleInput ? handleCheck.error : undefined)}
                helperText={
                  handleCheck.valid
                    ? `@${handleCheck.normalized} respecte le format officiel.`
                    : '3 à 24 caractères : lettres minuscules, chiffres ou underscore (_)'
                }
              />

              <div className="flex flex-wrap gap-2">
                {['cayo_kin', 'ndeko_vibes', 'kin_studio'].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setHandleInput(suggestion);
                      setFormError('');
                    }}
                    className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 text-[#7C4DFF] hover:bg-[#7C4DFF]/15 cursor-pointer"
                  >
                    @{suggestion}
                  </button>
                ))}
              </div>

              <QIButton
                variant="primary"
                size="lg"
                fullWidth
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={() => {
                  if (!handleCheck.valid) {
                    setFormError(handleCheck.error ?? 'Nom d’utilisateur invalide.');
                    return;
                  }
                  setFormError('');
                  setStep('signup_credentials');
                }}
              >
                Continuer avec @{handleCheck.normalized || '…'}
              </QIButton>
            </div>
          )}

          {/* 4. Inscription (mot de passe sans téléphone) */}
          {step === 'signup_credentials' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#7C4DFF]">Étape 2 / 4 · Inscription</p>
                <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  Protège @{handleCheck.normalized}
                </h2>
                <p className="text-sm text-[#1B1530]/70 dark:text-[#F8F6FF]/70">
                  Aucun numéro de téléphone demandé. Choisis un mot de passe solide (10 à 128
                  caractères).
                </p>
              </div>

              <QITextField
                label="Mot de passe"
                type={showPassword ? 'text' : 'password'}
                leftIcon={<Lock className="w-4 h-4" />}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setFormError('');
                }}
                placeholder="Minimum 10 caractères"
                autoComplete="new-password"
                error={
                  formError ||
                  (!passwordCheck.valid && passwordInput ? passwordCheck.error : undefined)
                }
                helperText="Minimum 10 caractères pour sécuriser ton compte."
                rightAction={
                  <button
                    type="button"
                    aria-label={showPassword ? 'Masquer' : 'Afficher'}
                    onClick={() => setShowPassword((s) => !s)}
                    className="p-1 text-[#1B1530]/60 dark:text-[#F8F6FF]/60 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />

              <QIButton
                variant="primary"
                size="lg"
                fullWidth
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={() => {
                  if (!passwordCheck.valid) {
                    setFormError(passwordCheck.error ?? 'Mot de passe invalide.');
                    return;
                  }
                  setFormError('');
                  setStep('signup_profile');
                }}
              >
                Étape suivante
              </QIButton>
            </div>
          )}

          {/* 7. Création du profil */}
          {step === 'signup_profile' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#7C4DFF]">Étape 3 / 4 · Profil</p>
                <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  Présente-toi
                </h2>
              </div>

              <QITextField
                label="Nom affiché"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setFormError('');
                }}
                placeholder="Ton prénom ou pseudo"
                error={formError}
              />
              <QITextField
                label="Ville"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="ex. Kinshasa"
              />
              <QITextField
                label="Bio courte"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Ce que tu partages sur QUID IBI"
              />

              <QIButton
                variant="primary"
                size="lg"
                fullWidth
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={() => {
                  if (!displayName.trim()) {
                    setFormError('Entre un nom affiché pour tes contacts.');
                    return;
                  }
                  setFormError('');
                  setStep('signup_avatar');
                }}
              >
                Choisir mon avatar
              </QIButton>
            </div>
          )}

          {/* 8. Choix de l'avatar */}
          {step === 'signup_avatar' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#7C4DFF]">Étape 4 / 4 · Avatar officiel</p>
                <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  Ton style d’avatar
                </h2>
              </div>

              <div className="flex flex-col items-center gap-3 py-3 rounded-3xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
                <QIAvatar initials={computedInitials} styleId={avatarStyle} size="xl" isOnline />
                <div className="text-center">
                  <p className="font-display font-bold text-base text-[#1B1530] dark:text-[#F8F6FF]">
                    {displayName || handleCheck.normalized}
                  </p>
                  <p className="text-xs font-medium text-[#7C4DFF]">
                    @{handleCheck.normalized} · {city || 'Kinshasa'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {AVATAR_STYLES.map((st) => {
                  const selected = st.id === avatarStyle;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setAvatarStyle(st.id)}
                      className={`flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all cursor-pointer ${
                        selected
                          ? 'border-[#7C4DFF] bg-[#7C4DFF]/12'
                          : 'border-transparent bg-[#ECE8F8]/70 dark:bg-[#ECE8F8]/8'
                      }`}
                    >
                      <QIAvatar initials={computedInitials} styleId={st.id} size="sm" />
                      <span className="text-xs font-medium text-[#1B1530] dark:text-[#F8F6FF]">
                        {st.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {formError && (
                <p className="text-xs text-[#FF4F9A] font-medium px-1">{formError}</p>
              )}

              <QIButton
                variant="accent"
                size="lg"
                fullWidth
                disabled={isSubmitting}
                leftIcon={<Check className="w-4 h-4" />}
                onClick={handleRegisterSubmit}
              >
                {isSubmitting ? 'Création du compte…' : 'Entrer dans QUID IBI'}
              </QIButton>
            </div>
          )}

          {/* 5. Connexion */}
          {step === 'login' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#7C4DFF]">Connexion</p>
                <h2 className="font-display text-2xl font-bold text-[#1B1530] dark:text-[#F8F6FF]">
                  Bon retour sur QUID IBI
                </h2>
                <p className="text-sm text-[#1B1530]/70 dark:text-[#F8F6FF]/70">
                  Connecte-toi avec ton @username et ton mot de passe, sans numéro de téléphone.
                </p>
              </div>

              <QITextField
                label="Ton @username"
                prefixText="@"
                value={handleInput}
                onChange={(e) => {
                  setHandleInput(e.target.value);
                  setFormError('');
                }}
                placeholder="ex. cayo_kin"
                autoComplete="username"
              />

              <QITextField
                label="Mot de passe"
                type={showPassword ? 'text' : 'password'}
                leftIcon={<Lock className="w-4 h-4" />}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setFormError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isSubmitting) {
                    void handleLoginSubmit();
                  }
                }}
                placeholder="••••••••••"
                autoComplete="current-password"
                error={formError}
                rightAction={
                  <button
                    type="button"
                    aria-label={showPassword ? 'Masquer' : 'Afficher'}
                    onClick={() => setShowPassword((s) => !s)}
                    className="p-1 text-[#1B1530]/60 dark:text-[#F8F6FF]/60 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
              />

              <div className="space-y-3">
                <QIButton
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={isSubmitting}
                  onClick={handleLoginSubmit}
                >
                  {isSubmitting ? 'Connexion…' : 'Se connecter'}
                </QIButton>
                <QIButton
                  variant="ghost"
                  size="md"
                  fullWidth
                  disabled={isSubmitting}
                  onClick={() => {
                    setFormError('');
                    setStep('signup_handle');
                  }}
                >
                  Créer un nouveau @username
                </QIButton>
              </div>
            </div>
          )}
        </div>

        {/* Footer note */}
        <p className="text-[11px] text-center text-[#1B1530]/55 dark:text-[#F8F6FF]/55">
          Authentification sécurisée via Supabase · Sans numéro de téléphone
        </p>
      </div>
    </div>
  );
};
