import { saveAuthSession } from './authSession.js'

const expiredCookie = 'di_ichi_sso=; Domain=di-ichi.edu.vn; Path=/; Max-Age=0; Secure; SameSite=Strict'

export function consumeSsoHandoff() {
  try {
    const cookie = document.cookie.split('; ').find((item) => item.startsWith('di_ichi_sso='))
    if (!cookie) return

    let data
    try {
      data = JSON.parse(decodeURIComponent(cookie.slice('di_ichi_sso='.length)))
    } catch {
      document.cookie = expiredCookie
      return
    }
    if (data?.userType !== 'TEACHER') return

    document.cookie = expiredCookie
    if (typeof data.accessToken !== 'string' || !data.accessToken.trim()) return
    const { accessToken, userId, userType, deviceId, branchId, adminScope, fullName } = data
    saveAuthSession({ accessToken, userId, userType, deviceId, branchId, adminScope, fullName }, false)
  } catch {
    // Trình duyệt có thể chặn cookie hoặc bộ nhớ phiên.
  }
}
