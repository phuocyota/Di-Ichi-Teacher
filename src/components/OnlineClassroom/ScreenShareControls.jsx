import { useState } from 'react';
import { TrackToggle, useLocalParticipantPermissions } from '@livekit/components-react';
import { Track } from 'livekit-client';

const shareQualityKey = 'live-classroom.share-quality';
const shareQualities = [
  ['balanced', 'Cân bằng', 1920, 1080, 15, 3_000_000],
  ['slides', 'Slide, tài liệu', 1920, 1080, 8, 2_000_000],
  ['low', 'Máy yếu', 1280, 720, 15, 1_500_000],
].map(([id, label, width, height, frameRate, maxBitrate]) => ({
  id, label,
  captureOptions: { audio: true, selfBrowserSurface: 'include', resolution: { width, height, frameRate } },
  publishOptions: { screenShareEncoding: { maxBitrate, maxFramerate: frameRate } },
}));

export function ScreenShareControls({ onDeviceError }) {
  const permissions = useLocalParticipantPermissions();
  const [sharing, setSharing] = useState(false);
  const [quality, setQuality] = useState(() => {
    let saved;
    try { saved = localStorage.getItem(shareQualityKey); } catch { /* Optional preference. */ }
    return shareQualities.find(item => item.id === saved) ?? shareQualities[0];
  });
  if (!permissions) return null;
  const changeQuality = event => {
    const id = event.target.value;
    setQuality(shareQualities.find(item => item.id === id));
    try { localStorage.setItem(shareQualityKey, id); } catch { /* Optional preference. */ }
  };
  const hint = 'Chữ nhỏ có thể kém sắc nét.';
  return <>
    <TrackToggle
      source={Track.Source.ScreenShare}
      captureOptions={quality.captureOptions}
      publishOptions={quality.publishOptions}
      onChange={setSharing}
      onDeviceError={error => onDeviceError(error.message)}
    >
      {sharing ? 'Stop screen share' : 'Share screen'}
    </TrackToggle>
    <label className="live-share-quality">
      Chất lượng chia sẻ
      <select value={quality.id} onChange={changeQuality} disabled={sharing}
        title={sharing ? 'Dừng chia sẻ để thay đổi chất lượng.' : quality.id === 'low' ? hint : undefined}>
        {shareQualities.map(({ id, label }) => (
          <option key={id} value={id} title={id === 'low' ? hint : undefined}>{label}</option>
        ))}
      </select>
    </label>
  </>;
}
