import React from 'react';
import { Mic, MicOff, PhoneOff, RefreshCw, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { QIIconButton } from './QIIconButton';

export interface QICallControlsProps {
  mediaType: 'audio' | 'video';
  isMuted: boolean;
  isSpeakerOn: boolean;
  isCameraOn: boolean;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onToggleCamera: () => void;
  onSwitchCamera?: () => void;
  onHangup: () => void;
}

export const QICallControls: React.FC<QICallControlsProps> = ({
  mediaType,
  isMuted,
  isSpeakerOn,
  isCameraOn,
  onToggleMute,
  onToggleSpeaker,
  onToggleCamera,
  onSwitchCamera,
  onHangup,
}) => {
  return (
    <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 rounded-full bg-[#ECE8F8]/14 backdrop-blur-xl border border-[#ECE8F8]/20">
      <QIIconButton
        label={isMuted ? 'Activer le micro' : 'Couper le micro'}
        variant={isMuted ? 'turquoise' : 'ghost'}
        size="lg"
        className={!isMuted ? 'bg-[#F8F6FF]/15 text-[#F8F6FF] hover:bg-[#F8F6FF]/25' : ''}
        onClick={onToggleMute}
      >
        {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
      </QIIconButton>

      <QIIconButton
        label={isSpeakerOn ? 'Couper le haut-parleur' : 'Activer le haut-parleur'}
        variant={isSpeakerOn ? 'turquoise' : 'ghost'}
        size="lg"
        className={!isSpeakerOn ? 'bg-[#F8F6FF]/15 text-[#F8F6FF] hover:bg-[#F8F6FF]/25' : ''}
        onClick={onToggleSpeaker}
      >
        {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
      </QIIconButton>

      {mediaType === 'video' && (
        <>
          <QIIconButton
            label={isCameraOn ? 'Couper la caméra' : 'Activer la caméra'}
            variant={!isCameraOn ? 'turquoise' : 'ghost'}
            size="lg"
            className={isCameraOn ? 'bg-[#F8F6FF]/15 text-[#F8F6FF] hover:bg-[#F8F6FF]/25' : ''}
            onClick={onToggleCamera}
          >
            {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </QIIconButton>

          {onSwitchCamera && (
            <QIIconButton
              label="Changer de caméra"
              variant="ghost"
              size="lg"
              className="bg-[#F8F6FF]/15 text-[#F8F6FF] hover:bg-[#F8F6FF]/25"
              onClick={onSwitchCamera}
            >
              <RefreshCw className="w-5 h-5" />
            </QIIconButton>
          )}
        </>
      )}

      <QIIconButton
        label="Raccrocher"
        variant="accent"
        size="lg"
        onClick={onHangup}
      >
        <PhoneOff className="w-5 h-5" />
      </QIIconButton>
    </div>
  );
};
