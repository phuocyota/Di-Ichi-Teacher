import { useEffect, useState } from "react";
import { portalRequest } from "../services/portalApi.js";

export function useAvatarUrl(fileId) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    setImage(null);
    if (!fileId) return;
    const controller = new AbortController();
    let url;
    portalRequest(`/files/${encodeURIComponent(fileId)}`, {
      download: true,
      signal: controller.signal,
    }).then(({ blob }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setImage({ fileId, url });
    }).catch(() => {
      // Giữ tên viết tắt khi không tải được ảnh.
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileId]);
  return image && image.fileId === fileId ? image.url : null;
}
