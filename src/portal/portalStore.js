import { createContext, useContext, useEffect } from "react";
export const PortalContext = createContext(null);
export const usePortal = () => useContext(PortalContext);

/**
 * Màn hình khai báo phần snapshot nó cần; provider chỉ tải và đồng bộ các phần đang được dùng.
 * Đăng ký toàn bộ màn, chỉ chờ các phần cần cho tab đang mở.
 */
export function usePortalSections(sections, required = sections) {
  const portal = usePortal();
  const key = [...new Set(sections)].sort().join(",");
  const register = portal?.register;
  useEffect(
    () => register?.(key ? key.split(",") : []),
    [key, register],
  );
  return Boolean(
    portal?.data &&
      required.every(
        (section) => !portal.sectionErrors?.[section] && portal.data[section] !== undefined,
      ),
  );
}
