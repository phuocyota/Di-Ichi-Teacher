import React from 'react';
import { backgrounds } from './assets.js';

export function EffectsPanel({ effects }) {
  if (!effects?.enabled) return null;
  const { settings, supported, canProcess, status, imageError, imageBusy, hasImage, update, selectImage } = effects;
  return <section className="live-effects-panel" aria-label="Hiệu ứng camera">
    {!supported && <p role="status">Thiết bị hoặc trình duyệt không hỗ trợ hiệu ứng camera.</p>}
    {status === 'failed' && <p role="status">Không tải được hiệu ứng. Camera vẫn hoạt động bình thường.</p>}
    {imageError && <p role="alert">Không thể dùng ảnh này. Hãy chọn ảnh JPEG, PNG hoặc WebP tối đa 8 MB.</p>}
    <fieldset disabled={!canProcess || imageBusy} className="live-engagement-form">
      <label>Hình nền
        <select value={settings.background} onChange={(event) => update({ background: event.target.value })}>
          <option value="none">Không dùng hình nền</option>
          <option value="blur">Làm mờ nhẹ</option>
          <option value="blur-strong">Làm mờ mạnh</option>
          {Object.entries(backgrounds).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
          {(hasImage || settings.background === 'custom') && <option value="custom">Ảnh của bạn</option>}
        </select>
      </label>
      <label>Chọn ảnh từ thiết bị
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          void selectImage(event.target.files?.[0]);
          event.target.value = '';
        }} />
      </label>
    </fieldset>
  </section>;
}
