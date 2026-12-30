import {
  MusicNotesIcon,
  SpeakerHighIcon,
  SpeakerSimpleSlashIcon,
  SpeakerXIcon,
} from '@phosphor-icons/react';

interface AudioControlsProps {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  bgmPlaying: boolean;
  bgmNeedsUnlock: boolean;
  onToggleBgm: () => void;
  onToggleSfx: () => void;
}

export function AudioControls({
  bgmEnabled,
  sfxEnabled,
  bgmPlaying,
  bgmNeedsUnlock,
  onToggleBgm,
  onToggleSfx,
}: AudioControlsProps) {
  return (
    <div className="audio-dock" role="group" aria-label="Điều khiển âm thanh">
      <button
        type="button"
        className={`audio-btn ${bgmEnabled ? 'is-on' : 'is-off'}`}
        aria-pressed={bgmEnabled}
        aria-label={bgmEnabled ? 'Tắt nhạc nền' : 'Bật nhạc nền'}
        title={
          bgmEnabled
            ? bgmNeedsUnlock && !bgmPlaying
              ? 'Chạm để phát nhạc nền'
              : 'Tắt nhạc nền'
            : 'Bật nhạc nền'
        }
        onClick={onToggleBgm}
      >
        {bgmEnabled ? (
          bgmPlaying ? (
            <span className="audio-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <MusicNotesIcon size={17} weight="bold" aria-hidden="true" />
          )
        ) : (
          <SpeakerSimpleSlashIcon size={17} weight="bold" aria-hidden="true" />
        )}
        <span className="audio-btn__label">Nhạc nền</span>
        {bgmEnabled && bgmNeedsUnlock && !bgmPlaying && (
          <span className="audio-btn__dot" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        className={`audio-btn ${sfxEnabled ? 'is-on' : 'is-off'}`}
        aria-pressed={sfxEnabled}
        aria-label={sfxEnabled ? 'Tắt âm thanh quay món' : 'Bật âm thanh quay món'}
        title={sfxEnabled ? 'Tắt âm quay' : 'Bật âm quay'}
        onClick={onToggleSfx}
      >
        {sfxEnabled ? (
          <SpeakerHighIcon size={17} weight="bold" aria-hidden="true" />
        ) : (
          <SpeakerXIcon size={17} weight="bold" aria-hidden="true" />
        )}
        <span className="audio-btn__label">Âm quay</span>
      </button>
    </div>
  );
}
