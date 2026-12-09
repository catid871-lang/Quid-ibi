import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { ChatMessage } from '../../types/quidibi';
import { formatCallDuration } from '../../utils/quidibiLogic';
import {
  computeWaveformPeaks,
  formatFileSize,
  resolveVoiceComposerPhase,
  resolveVoiceExtensionAndMime,
  selectSupportedVoiceRecorderMimeType,
  validateChatAttachmentFile,
  type ChatMediaKind,
  type RecorderCodecChoice,
} from '../../utils/mediaValidation';
import { probeBrowserMediaMetadata } from '../../services/mediaService';
import { QIIconButton } from './QIIconButton';

export interface MediaDraftPayload {
  file: File | Blob;
  prebufferedBytes: ArrayBuffer;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  extension: string;
  kind: ChatMediaKind;
  durationMs?: number;
  width?: number;
  height?: number;
  waveform?: number[];
}

export interface QIChatInputProps {
  value: string;
  onChange: (text: string) => void;
  onSend: (payload: {
    text: string;
    media?: MediaDraftPayload;
    replyToId?: string;
  }) => void | Promise<void>;
  replyTarget?: ChatMessage | null;
  onCancelReply?: () => void;
  isSending?: boolean;
}

interface PreviewableMediaDraft extends MediaDraftPayload {
  previewUrl?: string;
}

function mapMicrophoneError(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return 'Impossible d’accéder au microphone sur cet appareil.';
  }
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  const msg = 'message' in err ? String((err as { message: unknown }).message) : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Autorisation du microphone refusée. Active le micro dans les paramètres de ton navigateur ou d’Android.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Aucun microphone détecté sur cet appareil.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Le microphone est déjà utilisé par une autre application.';
  }
  if (name === 'SecurityError') {
    return 'Enregistrement audio bloqué (contexte HTTPS sécurisé requis).';
  }
  return msg || 'Erreur lors de l’initialisation du microphone.';
}

export const QIChatInput: React.FC<QIChatInputProps> = ({
  value,
  onChange,
  onSend,
  replyTarget,
  onCancelReply,
  isSending = false,
}) => {
  const [showMediaTray, setShowMediaTray] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PreviewableMediaDraft | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [isPreparingFile, setIsPreparingFile] = useState(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isPreparingVoice, setIsPreparingVoice] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>(() =>
    Array.from({ length: 18 }, () => 22)
  );
  const [voiceDraft, setVoiceDraft] = useState<PreviewableMediaDraft | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewCurrentSec, setPreviewCurrentSec] = useState(0);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraPhotoInputRef = useRef<HTMLInputElement>(null);
  const cameraVideoInputRef = useRef<HTMLInputElement>(null);
  const docsInputRef = useRef<HTMLInputElement>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartTimeRef = useRef<number>(0);
  const recordedSamplesRef = useRef<number[]>([]);
  const discardRecordingRef = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelIntervalRef = useRef<number | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopRecordingHardware = () => {
    if (levelIntervalRef.current !== null) {
      window.clearInterval(levelIntervalRef.current);
      levelIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  const activeObjectUrlsRef = useRef<Set<string>>(new Set());

  const trackObjectUrl = (url: string) => {
    activeObjectUrlsRef.current.add(url);
    return url;
  };

  const releaseObjectUrl = (url?: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    activeObjectUrlsRef.current.delete(url);
  };

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      setRecordMs(Date.now() - recordStartTimeRef.current);
    }, 200);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    const urls = activeObjectUrlsRef.current;
    return () => {
      stopRecordingHardware();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      for (const u of urls) {
        URL.revokeObjectURL(u);
      }
      urls.clear();
    };
  }, []);

  const clearPendingMedia = () => {
    releaseObjectUrl(pendingMedia?.previewUrl);
    setPendingMedia(null);
  };

  const clearVoiceDraft = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setIsPreviewPlaying(false);
    setPreviewCurrentSec(0);
    setComposerError(null);
    releaseObjectUrl(voiceDraft?.previewUrl);
    setVoiceDraft(null);
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setComposerError(null);
    setShowMediaTray(false);
    setIsPreparingFile(true);

    try {
      const checked = await validateChatAttachmentFile(file);
      if (
        !checked.valid ||
        !checked.buffer ||
        !checked.kind ||
        !checked.mimeType ||
        !checked.extension
      ) {
        setComposerError(checked.error ?? 'Fichier refusé.');
        return;
      }

      const meta = await probeBrowserMediaMetadata(file, checked.kind);
      const previewUrl =
        checked.kind === 'image' || checked.kind === 'video'
          ? trackObjectUrl(URL.createObjectURL(file))
          : undefined;

      clearPendingMedia();
      clearVoiceDraft();
      setPendingMedia({
        file,
        prebufferedBytes: checked.buffer,
        originalFilename: checked.originalFilename ?? file.name,
        mimeType: checked.mimeType,
        byteSize: checked.byteSize ?? checked.buffer.byteLength,
        extension: checked.extension,
        kind: checked.kind,
        durationMs: meta.durationMs,
        width: meta.width,
        height: meta.height,
        previewUrl,
      });
    } finally {
      setIsPreparingFile(false);
    }
  };

  const handleStartVoiceRecording = async () => {
    if (isSending || isPreparingFile || isRecording) return;
    setComposerError(null);
    setShowMediaTray(false);
    clearPendingMedia();
    clearVoiceDraft();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setComposerError(
        'L’enregistrement vocal n’est pas disponible dans ce navigateur ou WebView.'
      );
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setComposerError(
        'MediaRecorder non supporté sur cet appareil. Tu peux toutefois joindre un fichier audio.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const codec = selectSupportedVoiceRecorderMimeType();
      let recorder: MediaRecorder;
      let usedCodec: RecorderCodecChoice | null = null;
      if (codec) {
        try {
          recorder = new MediaRecorder(stream, { mimeType: codec.recorderMimeType });
          usedCodec = codec;
        } catch {
          recorder = new MediaRecorder(stream);
        }
      } else {
        recorder = new MediaRecorder(stream);
      }

      recordChunksRef.current = [];
      recordedSamplesRef.current = [];
      discardRecordingRef.current = false;
      recordStartTimeRef.current = Date.now();
      setRecordMs(0);

      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            try {
              mediaRecorderRef.current.stop();
            } catch {
              stopRecordingHardware();
              setIsRecording(false);
              setRecordMs(0);
            }
          }
        });
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        stopRecordingHardware();
        setIsRecording(false);
        setRecordMs(0);
        setComposerError('Erreur pendant l’enregistrement audio.');
      };

      recorder.onstop = async () => {
        const wasDiscarded = discardRecordingRef.current;
        const elapsedMs = Math.max(400, Date.now() - recordStartTimeRef.current);
        const chunks = [...recordChunksRef.current];
        const sampledLevels = [...recordedSamplesRef.current];
        const recorderActualMime = recorder.mimeType || usedCodec?.recorderMimeType || '';
        const { extension: ext, storageMimeType } = resolveVoiceExtensionAndMime(
          recorderActualMime,
          usedCodec
        );
        stopRecordingHardware();
        setIsRecording(false);
        setRecordMs(0);

        if (wasDiscarded || chunks.length === 0) {
          if (!wasDiscarded) {
            setComposerError('Enregistrement audio trop court. Maintiens au moins 1 seconde.');
          }
          return;
        }

        const rawBlob = new Blob(chunks, { type: recorderActualMime || storageMimeType });
        if (rawBlob.size < 64) {
          setComposerError('Enregistrement audio trop court. Maintiens au moins 1 seconde.');
          return;
        }

        setIsPreparingVoice(true);
        try {
          const filename = `vocal_${new Date()
            .toISOString()
            .replace(/[:.]/g, '-')}.${ext}`;
          const checked = await validateChatAttachmentFile(rawBlob, {
            name: filename,
            forceVoice: true,
          });

          if (
            !checked.valid ||
            !checked.buffer ||
            !checked.mimeType ||
            !checked.extension
          ) {
            setComposerError(
              checked.error ?? 'Format audio enregistré non reconnu.'
            );
            return;
          }

          const meta = await probeBrowserMediaMetadata(rawBlob, 'voice');
          const durationMs = meta.durationMs ?? elapsedMs;
          const waveform =
            meta.waveform ??
            (sampledLevels.length > 0
              ? computeWaveformPeaks(sampledLevels, 20)
              : computeWaveformPeaks([28, 52, 40, 74, 60, 44, 68, 36], 20));
          const previewUrl = trackObjectUrl(URL.createObjectURL(rawBlob));

          setVoiceDraft({
            file: rawBlob,
            prebufferedBytes: checked.buffer,
            originalFilename: filename,
            mimeType: checked.mimeType,
            byteSize: checked.byteSize ?? checked.buffer.byteLength,
            extension: checked.extension,
            kind: 'voice',
            durationMs,
            waveform,
            previewUrl,
          });
        } catch {
          setComposerError('Impossible de préparer l’aperçu du message vocal. Réessaie.');
        } finally {
          setIsPreparingVoice(false);
        }
      };

      // Live audio level metering (graceful if WebAudio unavailable)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);

          levelIntervalRef.current = window.setInterval(() => {
            analyser.getByteFrequencyData(dataArr);
            let sum = 0;
            for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
            const avg = dataArr.length > 0 ? sum / dataArr.length : 0;
            const norm = Math.max(18, Math.min(100, Math.round((avg / 140) * 100)));
            recordedSamplesRef.current.push(norm);
            setLiveLevels((prev) => [...prev.slice(1), norm]);
          }, 120);
        }
      } catch {
        // Level metering is visual-only; recording continues normally
      }

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
    } catch (err) {
      stopRecordingHardware();
      setIsRecording(false);
      setComposerError(mapMicrophoneError(err));
    }
  };

  const handleStopRecordingToPreview = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') {
      stopRecordingHardware();
      setIsRecording(false);
      setRecordMs(0);
      return;
    }
    discardRecordingRef.current = false;
    try {
      rec.stop();
    } catch {
      stopRecordingHardware();
      setIsRecording(false);
      setRecordMs(0);
      setComposerError('Impossible de finaliser l’enregistrement audio.');
    }
  };

  const handleCancelRecording = () => {
    const rec = mediaRecorderRef.current;
    discardRecordingRef.current = true;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        stopRecordingHardware();
        setIsRecording(false);
        setRecordMs(0);
      }
    } else {
      stopRecordingHardware();
      setIsRecording(false);
      setRecordMs(0);
    }
  };

  const handleSendVoiceDraft = async () => {
    if (!voiceDraft || isSending) return;
    const payload: MediaDraftPayload = {
      file: voiceDraft.file,
      prebufferedBytes: voiceDraft.prebufferedBytes,
      originalFilename: voiceDraft.originalFilename,
      mimeType: voiceDraft.mimeType,
      byteSize: voiceDraft.byteSize,
      extension: voiceDraft.extension,
      kind: 'voice',
      durationMs: voiceDraft.durationMs,
      waveform: voiceDraft.waveform,
    };
    clearVoiceDraft();
    setComposerError(null);
    await onSend({ text: '', media: payload });
  };

  const voicePhase = resolveVoiceComposerPhase({
    isRecording,
    isPreparingVoice,
    hasVoiceDraft: Boolean(voiceDraft),
  });

  const canSendTextOrMedia =
    !isSending &&
    !isPreparingFile &&
    voicePhase === 'idle' &&
    (value.trim().length > 0 || Boolean(pendingMedia));

  const handleSendTextOrMedia = async () => {
    if (!canSendTextOrMedia) return;
    const textToSend = value.trim();
    const mediaPayload: MediaDraftPayload | undefined = pendingMedia
      ? {
          file: pendingMedia.file,
          prebufferedBytes: pendingMedia.prebufferedBytes,
          originalFilename: pendingMedia.originalFilename,
          mimeType: pendingMedia.mimeType,
          byteSize: pendingMedia.byteSize,
          extension: pendingMedia.extension,
          kind: pendingMedia.kind,
          durationMs: pendingMedia.durationMs,
          width: pendingMedia.width,
          height: pendingMedia.height,
        }
      : undefined;

    clearPendingMedia();
    setShowMediaTray(false);
    setComposerError(null);
    await onSend({ text: textToSend, media: mediaPayload });
  };

  const toggleVoicePreviewPlayback = () => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (isPreviewPlaying) {
      audio.pause();
      setIsPreviewPlaying(false);
    } else {
      if (audio.error || audio.readyState === 0) {
        audio.load();
      }
      if (
        audio.ended ||
        (Number.isFinite(audio.duration) &&
          audio.duration > 0 &&
          audio.currentTime >= audio.duration - 0.1)
      ) {
        audio.currentTime = 0;
      }
      void audio.play().then(
        () => {
          setComposerError(null);
          setIsPreviewPlaying(true);
        },
        () => {
          setIsPreviewPlaying(false);
          setComposerError('Lecture de l’aperçu audio impossible.');
        }
      );
    }
  };

  return (
    <div className="px-3 sm:px-4 pt-2 pb-3 bg-[#F8F6FF]/95 dark:bg-[#1B1530]/95 backdrop-blur-md border-t border-[#1B1530]/8 dark:border-[#ECE8F8]/12">
      {/* Hidden native inputs for Android / Desktop file & camera capture */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif,video/mp4,video/quicktime,video/webm,video/3gpp"
        className="hidden"
        aria-label="Sélectionner une photo ou une vidéo"
        onChange={handleFilePicked}
      />
      <input
        ref={cameraPhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Prendre une photo avec la caméra"
        onChange={handleFilePicked}
      />
      <input
        ref={cameraVideoInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        className="hidden"
        aria-label="Filmer une vidéo avec la caméra"
        onChange={handleFilePicked}
      />
      <input
        ref={docsInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.txt,.csv,.md,.zip,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.text,application/vnd.oasis.opendocument.spreadsheet,text/plain,text/csv,text/markdown,application/zip"
        className="hidden"
        aria-label="Joindre un document PDF ou fichier"
        onChange={handleFilePicked}
      />

      {/* Composer validation / permission error banner */}
      {composerError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 mb-2 px-3.5 py-2 rounded-2xl bg-[#FF4F9A]/14 border border-[#FF4F9A]/45 text-xs text-[#1B1530] dark:text-[#F8F6FF]"
        >
          <span className="leading-snug">{composerError}</span>
          <button
            type="button"
            onClick={() => setComposerError(null)}
            aria-label="Fermer l'alerte"
            className="p-0.5 rounded-full hover:bg-[#1B1530]/10 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Reply preview bar */}
      {replyTarget && (
        <div className="flex items-center justify-between gap-2 mb-2 px-3.5 py-2 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10 border border-[#7C4DFF]/25">
          <div className="min-w-0">
            <p className="text-[11px] font-display font-semibold text-[#7C4DFF]">
              Réponse au message
            </p>
            <p className="text-xs text-[#1B1530]/75 dark:text-[#F8F6FF]/75 truncate">
              {replyTarget.text ||
                (replyTarget.voiceNote
                  ? 'Message vocal'
                  : replyTarget.attachment?.title ?? 'Pièce jointe')}
            </p>
          </div>
          {onCancelReply && (
            <button
              type="button"
              onClick={onCancelReply}
              aria-label="Annuler la réponse"
              className="p-1.5 rounded-full hover:bg-[#1B1530]/10 dark:hover:bg-[#F8F6FF]/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Pending file / media pre-send preview */}
      {pendingMedia && (
        <div className="flex items-center justify-between gap-3 mb-2 p-2.5 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 border border-[#7C4DFF]/25">
          <div className="flex items-center gap-3 min-w-0">
            {pendingMedia.kind === 'image' && pendingMedia.previewUrl ? (
              <img
                src={pendingMedia.previewUrl}
                alt={pendingMedia.originalFilename}
                className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[#1B1530]/10"
              />
            ) : pendingMedia.kind === 'video' && pendingMedia.previewUrl ? (
              <video
                src={pendingMedia.previewUrl}
                muted
                playsInline
                preload="metadata"
                className="w-14 h-12 rounded-xl object-cover shrink-0 bg-[#1B1530]"
              />
            ) : (
              <span className="w-11 h-11 rounded-xl bg-[#7C4DFF] text-[#F8F6FF] flex items-center justify-center shrink-0">
                {pendingMedia.kind === 'pdf' ? (
                  <FileText className="w-5 h-5" />
                ) : pendingMedia.extension === 'xls' ||
                  pendingMedia.extension === 'xlsx' ||
                  pendingMedia.extension === 'csv' ? (
                  <FileSpreadsheet className="w-5 h-5" />
                ) : pendingMedia.kind === 'file' ? (
                  <FileArchive className="w-5 h-5" />
                ) : (
                  <FileText className="w-5 h-5" />
                )}
              </span>
            )}

            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] truncate">
                {pendingMedia.originalFilename}
              </p>
              <p className="text-[11px] text-[#7C4DFF] dark:text-[#2EE6C5] tabular-nums">
                {pendingMedia.extension.toUpperCase()} · {formatFileSize(pendingMedia.byteSize)}
                {pendingMedia.durationMs
                  ? ` · ${formatCallDuration(Math.max(1, Math.round(pendingMedia.durationMs / 1000)))}`
                  : ''}
                {pendingMedia.width && pendingMedia.height
                  ? ` · ${pendingMedia.width}×${pendingMedia.height}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={clearPendingMedia}
            aria-label="Retirer la pièce jointe"
            className="p-1.5 rounded-full hover:bg-[#1B1530]/10 dark:hover:bg-[#F8F6FF]/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hidden audio player for voice draft preview */}
      {voiceDraft?.previewUrl && (
        <audio
          key={voiceDraft.previewUrl}
          ref={previewAudioRef}
          src={voiceDraft.previewUrl}
          preload="auto"
          onTimeUpdate={(ev) => {
            const cur = ev.currentTarget.currentTime;
            if (Number.isFinite(cur)) {
              setPreviewCurrentSec(Math.floor(cur));
            }
          }}
          onEnded={() => {
            setIsPreviewPlaying(false);
            setPreviewCurrentSec(0);
          }}
          onError={() => {
            if (isPreviewPlaying) {
              setComposerError('Lecture de l’aperçu audio impossible.');
            }
            setIsPreviewPlaying(false);
          }}
        />
      )}

      {/* Attachment picker tray */}
      {showMediaTray && voicePhase === 'idle' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2.5 p-2 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/10">
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8F6FF] dark:bg-[#1B1530] hover:border-[#7C4DFF] border border-transparent text-left cursor-pointer transition-colors"
          >
            <span className="w-8 h-8 rounded-xl bg-[#7C4DFF]/15 text-[#7C4DFF] flex items-center justify-center shrink-0">
              <ImageIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] truncate">
                Galerie
              </p>
              <p className="text-[10px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                Photos & vidéos
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => cameraPhotoInputRef.current?.click()}
            className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8F6FF] dark:bg-[#1B1530] hover:border-[#FF4F9A] border border-transparent text-left cursor-pointer transition-colors"
          >
            <span className="w-8 h-8 rounded-xl bg-[#FF4F9A]/15 text-[#FF4F9A] flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] truncate">
                Photo
              </p>
              <p className="text-[10px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                Caméra directe
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => cameraVideoInputRef.current?.click()}
            className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8F6FF] dark:bg-[#1B1530] hover:border-[#2EE6C5] border border-transparent text-left cursor-pointer transition-colors"
          >
            <span className="w-8 h-8 rounded-xl bg-[#2EE6C5]/20 text-[#1B1530] dark:text-[#2EE6C5] flex items-center justify-center shrink-0">
              <Video className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] truncate">
                Vidéo
              </p>
              <p className="text-[10px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                Caméra vidéo
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => docsInputRef.current?.click()}
            className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F8F6FF] dark:bg-[#1B1530] hover:border-[#7C4DFF] border border-transparent text-left cursor-pointer transition-colors"
          >
            <span className="w-8 h-8 rounded-xl bg-[#7C4DFF]/15 text-[#7C4DFF] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] truncate">
                Document
              </p>
              <p className="text-[10px] text-[#1B1530]/60 dark:text-[#F8F6FF]/60 truncate">
                PDF, Office, ZIP
              </p>
            </div>
          </button>
        </div>
      )}

      {/* Composer row — switches cleanly between idle, recording, preparing_voice, and voice_preview */}
      {voicePhase === 'voice_preview' && voiceDraft ? (
        <div
          data-testid="voice-preview-bar"
          className="flex items-center gap-2.5 p-2 rounded-2xl bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 border border-[#7C4DFF]/35"
        >
          <QIIconButton
            label="Supprimer l’enregistrement vocal"
            variant="surface"
            size="md"
            onClick={clearVoiceDraft}
          >
            <Trash2 className="w-4 h-4 text-[#FF4F9A]" />
          </QIIconButton>

          <button
            type="button"
            onClick={toggleVoicePreviewPlayback}
            aria-label={
              isPreviewPlaying ? 'Mettre en pause l’aperçu vocal' : 'Écouter l’aperçu vocal'
            }
            className="w-10 h-10 rounded-full bg-[#7C4DFF] text-[#F8F6FF] flex items-center justify-center shrink-0 cursor-pointer shadow-[0_4px_12px_rgba(124,77,255,0.28)]"
          >
            {isPreviewPlaying ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-end gap-0.5 h-5">
              {(() => {
                const bars = voiceDraft.waveform ?? [];
                const totalSec = Math.max(
                  1,
                  Math.round((voiceDraft.durationMs ?? 1000) / 1000)
                );
                const progressRatio = isPreviewPlaying
                  ? Math.min(1, previewCurrentSec / totalSec)
                  : 0;
                return bars.map((amp, i) => {
                  const active =
                    bars.length > 0 && i / bars.length <= progressRatio && isPreviewPlaying;
                  return (
                    <span
                      key={i}
                      style={{ height: `${Math.max(20, amp)}%` }}
                      className={`w-1 rounded-full transition-colors ${
                        active
                          ? 'bg-[#FF4F9A]'
                          : 'bg-[#7C4DFF]/75 dark:bg-[#2EE6C5]/80'
                      }`}
                    />
                  );
                });
              })()}
            </div>
            <p className="text-[11px] text-[#1B1530]/75 dark:text-[#F8F6FF]/75 tabular-nums mt-0.5 truncate">
              {isPreviewPlaying
                ? `${formatCallDuration(previewCurrentSec)} / ${formatCallDuration(
                    Math.max(1, Math.round((voiceDraft.durationMs ?? 1000) / 1000))
                  )}`
                : formatCallDuration(
                    Math.max(1, Math.round((voiceDraft.durationMs ?? 1000) / 1000))
                  )}{' '}
              · {formatFileSize(voiceDraft.byteSize)} · Aperçu avant envoi
            </p>
          </div>

          <QIIconButton
            label="Envoyer le message vocal"
            variant="accent"
            size="md"
            disabled={isSending}
            onClick={() => void handleSendVoiceDraft()}
          >
            <Send className="w-4 h-4" />
          </QIIconButton>
        </div>
      ) : voicePhase === 'preparing_voice' ? (
        <div
          data-testid="voice-preparing-bar"
          className="flex items-center justify-center gap-2.5 min-h-[44px] px-4 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 border border-[#7C4DFF]/30 text-xs font-medium text-[#7C4DFF] dark:text-[#2EE6C5]"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[#7C4DFF] animate-pulse shrink-0" />
          <span>Préparation de l’aperçu vocal…</span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <QIIconButton
            label="Joindre un média ou fichier"
            variant={showMediaTray ? 'primary' : 'surface'}
            size="md"
            disabled={isRecording || isSending || isPreparingFile}
            onClick={() => setShowMediaTray((s) => !s)}
          >
            <Paperclip className="w-4 h-4" />
          </QIIconButton>

          {isRecording ? (
            <div className="flex-1 flex items-center justify-between gap-2.5 min-h-[44px] px-3.5 rounded-full bg-[#FF4F9A]/15 border border-[#FF4F9A]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF4F9A] animate-pulse shrink-0" />
                <span className="text-xs font-semibold text-[#1B1530] dark:text-[#F8F6FF] tabular-nums shrink-0">
                  {formatCallDuration(Math.floor(recordMs / 1000))}
                </span>
                <div className="hidden xs:flex items-center gap-0.5 h-5 overflow-hidden">
                  {liveLevels.slice(-12).map((lvl, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${Math.max(20, lvl)}%` }}
                      className="w-1 rounded-full bg-[#FF4F9A]"
                    />
                  ))}
                </div>
                <span className="hidden sm:inline text-[11px] text-[#1B1530]/65 dark:text-[#F8F6FF]/65 truncate">
                  ■ pour préécouter
                </span>
              </div>
              <button
                type="button"
                onClick={handleCancelRecording}
                className="text-xs font-semibold text-[#FF4F9A] px-2 py-1 rounded-full hover:bg-[#FF4F9A]/15 cursor-pointer shrink-0"
              >
                Annuler
              </button>
            </div>
          ) : (
            <div className="flex-1 flex items-center min-h-[44px] px-4 rounded-full bg-[#ECE8F8] dark:bg-[#ECE8F8]/12 border border-[#1B1530]/8 dark:border-[#ECE8F8]/14 focus-within:border-[#7C4DFF]">
              <input
                type="text"
                value={value}
                disabled={isSending || isPreparingFile}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendTextOrMedia();
                  }
                }}
                placeholder={
                  isPreparingFile
                    ? 'Préparation du fichier…'
                    : pendingMedia
                    ? 'Ajouter une légende (facultatif)…'
                    : 'Écrire un message…'
                }
                aria-label="Écrire un message"
                className="w-full bg-transparent text-sm text-[#1B1530] dark:text-[#F8F6FF] placeholder:text-[#1B1530]/45 dark:placeholder:text-[#F8F6FF]/45 focus:outline-none py-2 disabled:opacity-60"
              />
            </div>
          )}

          {isRecording ? (
            <QIIconButton
              label="Arrêter et préécouter le vocal"
              variant="primary"
              size="md"
              onClick={handleStopRecordingToPreview}
            >
              <Square className="w-4 h-4 fill-current" />
            </QIIconButton>
          ) : canSendTextOrMedia ? (
            <QIIconButton
              label="Envoyer le message"
              variant="accent"
              size="md"
              disabled={isSending || isPreparingFile}
              onClick={() => void handleSendTextOrMedia()}
            >
              <Send className="w-4 h-4" />
            </QIIconButton>
          ) : (
            <QIIconButton
              label="Enregistrer un message vocal"
              variant="primary"
              size="md"
              disabled={isSending || isPreparingFile}
              onClick={() => void handleStartVoiceRecording()}
            >
              <Mic className="w-4 h-4" />
            </QIIconButton>
          )}
        </div>
      )}
    </div>
  );
};
