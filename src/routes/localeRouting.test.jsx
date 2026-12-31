import { menuItems } from '../components/Layout/menu.js';
import React from 'react';
import { transferableAbortController } from 'node:util';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, matchRoutes, RouterProvider } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appRoutes } from './appRoutes.jsx';
import i18n from '../i18n/i18n.js';
import { I18nDomTranslator } from '../i18n/I18nDomTranslator.jsx';
import { localizedLoginPath, localizedPath } from '../i18n/localeRouting.js';

vi.mock('../services/classStaffApi.js', () => ({ getTeacherClassIds: async () => ['c2'] }));
let router;
globalThis.React = React;
// Dữ liệu cổng giáo viên: các loader gọi route GET riêng; test điều hướng chỉ cần dữ liệu rỗng.
vi.mock('../portal/portalLoaders.js', () => {
  const sections = ['courses', 'students', 'enrollments', 'schedules', 'homework', 'submissions', 'scores', 'certificates', 'records', 'notifications'];
  return {
    loadBase: async () => ({ profile: { id: 't1', userId: 'u1', name: 'Teacher Demo', userType: 'TEACHER' }, classes: [{ id: 'c1', name: 'Other' }, { id: 'c2', name: 'Class 2' }] }),
    SECTION_LOADERS: {
      ...Object.fromEntries(sections.map((section) => [section, async () => ({ [section]: [] })])),
      documents: async () => ({ documents: [], classDocuments: [] }),
    },
  };
});
const snapshot = {
  profile: { id: 't1', userId: 'u1', name: 'Teacher Demo', userType: 'TEACHER' },
  classes: [], courses: [], students: [], enrollments: [], schedules: [], homework: [],
  submissions: [], scores: [], certificates: [], records: [], notifications: [], documents: [], classDocuments: [],
};
function mount(path) {
  router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  return render(<I18nextProvider i18n={i18n}><I18nDomTranslator /><RouterProvider router={router} /></I18nextProvider>);
}
beforeEach(async () => {
  vi.stubGlobal('AbortController', class { constructor() { return transferableAbortController(); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.open = false; } });
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  await i18n.changeLanguage('vi');
  localStorage.setItem('diIchiTeacherSession', JSON.stringify({ accessToken: 'test-token' }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data: snapshot }) }));
});
afterEach(() => {
  cleanup(); router?.dispose(); vi.unstubAllGlobals();
  localStorage.clear(); sessionStorage.clear(); window.history.replaceState({}, '', '/');
});

describe('Locale routes', () => {
  it('opens English directly, keeps query/hash on language switch and restores language on Back', async () => {
    mount('/en/lich-giang-day?week=2026-11-02#calendar');
    expect(await screen.findByRole('heading', { name: 'Teaching schedule' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('link', { name: 'My lesson plans' })).toHaveAttribute('href', '/en/giao-an');
    expect(screen.getByRole('link', { name: 'User guide' })).toHaveAttribute('href', '/en/huong-dan');
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'vi' } });
    await waitFor(() => expect(router.state.location.pathname).toBe('/vn/lich-giang-day'));
    expect(router.state.location.search).toBe('?week=2026-11-02');
    expect(router.state.location.hash).toBe('#calendar');
    expect(await screen.findByRole('heading', { name: 'Lịch giảng dạy' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('vi');
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('heading', { name: 'Teaching schedule' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    fireEvent.click(screen.getByRole('link', { name: 'My classes' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/en/lop-hoc-cua-toi'));
  });
  it('keeps English on login redirects and preserves the requested lesson and filters', async () => {
    localStorage.removeItem('diIchiTeacherSession');
    mount('/en/soan-giao-an/plan-1?draft=1#block-2');
    expect(await screen.findByRole('heading', { name: 'Teacher login' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/en/login');
    expect(router.state.location.state.from).toBe('/en/soan-giao-an/plan-1?draft=1#block-2');
  });
  it('redirects legacy bookmarks to Vietnamese and retains their query and hash', async () => {
    mount('/lich-giang-day?week=2026-11-02#calendar');
    expect(await screen.findByRole('heading', { name: 'Lịch giảng dạy' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vn/lich-giang-day');
    expect(router.state.location.search).toBe('?week=2026-11-02');
    expect(router.state.location.hash).toBe('#calendar');
  });
  it('opens the public guide from a legacy URL and keeps sections and destinations localized', async () => {
    localStorage.removeItem('diIchiTeacherSession');
    mount('/huong-dan');
    expect(await screen.findByRole('heading', { name: 'Hướng dẫn sử dụng Di-Ichi Teacher' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vn/huong-dan');
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/vn/login');

    fireEvent.click(screen.getByRole('link', { name: 'Dạy online và xem bản ghi' }));
    await waitFor(() => expect(router.state.location.hash).toBe('#lop-online'));
    expect(screen.getByRole('region', { name: 'Dạy online và xem bản ghi' })).toHaveFocus();
    fireEvent.change(screen.getByRole('combobox', { name: 'Ngôn ngữ' }), { target: { value: 'en' } });
    expect(await screen.findByRole('heading', { name: 'Di-Ichi Teacher user guide' })).toBeInTheDocument();
    expect(router.state.location.hash).toBe('#lop-online');

    const onlineClasses = screen.getByRole('link', { name: 'Open Online classes' });
    expect(onlineClasses).toHaveAttribute('href', '/en/lop-hoc-online');
    fireEvent.click(onlineClasses);
    expect(await screen.findByRole('heading', { name: 'Teacher login' })).toBeInTheDocument();
    expect(router.state.location.state.from).toBe('/en/lop-hoc-online');
    fireEvent.click(await screen.findByRole('link', { name: 'User guide' }));
    expect(await screen.findByRole('heading', { name: 'Di-Ichi Teacher user guide' })).toBeInTheDocument();
  });
  it('uses the saved language for the root entry and localizes expired-session redirects', async () => {
    localStorage.setItem('di-ichi-language', 'en');
    mount('/');
    expect(await screen.findByRole('heading', { name: 'Teacher login' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/en/login');
    window.history.replaceState({}, '', '/en/lich-giang-day');
    expect(localizedLoginPath()).toBe('/en/login');
    window.history.replaceState({}, '', '/vn/lich-giang-day');
    expect(localizedLoginPath()).toBe('/vn/login');
  });
  it('replaces prefixes without changing IDs and leaves relative and external targets intact', () => {
    expect(localizedPath('/vn/giao-an/plan-1/tien-do?class=c1#scores', 'en')).toBe('/en/giao-an/plan-1/tien-do?class=c1#scores');
    expect(localizedPath({ pathname: '/en/login', search: '?next=1', hash: '#form' }, 'vn')).toEqual({ pathname: '/vn/login', search: '?next=1', hash: '#form' });
    for (const path of ['../lesson', '#scores', '?week=1', 'https://example.com', '//example.com']) expect(localizedPath(path, 'en')).toBe(path);
  });
  for (const path of ['ngan-hang-bai-tap', 'ngan-hang-de-thi']) {
    it.each(['vn', 'en'])(`removes ${path} from the menu and replaces its /%s bookmark`, async locale => {
      expect(menuItems.some(item => item.path === '/' + path)).toBe(false);
      mount(`/${locale}/${path}`);
      await waitFor(() => expect(router.state.location.pathname).toBe(`/${locale}/lop-hoc-cua-toi`));
      expect(router.state.historyAction).toBe('REPLACE');
    });
  }
  it('returns from a report to homework in the assigned class and clears the selection on exit', async () => {
    const data = { title: 'Report', classId: 'c2', items: [], readiness: [], results: [], totalStudents: 0, totalQuestions: 0 };
    fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data }) });
    mount('/vn/bai-tap/h1/bao-cao');
    await screen.findByText('Report');
    fireEvent.click(screen.getByText('← Bài tập'));
    expect(await screen.findByText('Giao bài tập')).toBeVisible();
    expect(screen.getByText('Class 2')).toBeVisible();
    expect(screen.getByText('Bài tập')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByText('← Tất cả lớp'));
    expect(await screen.findByText('Xem lớp')).toBeVisible();
    expect(router.state.location.search).toBe('');
  });
  it('uses the default tab for an unsupported tab name', async () => {
    mount('/vn/lop-hoc-cua-toi?class=c2&tab=unknown');
    expect(await screen.findByText('Học sinh')).toHaveAttribute('aria-pressed', 'true');
  });
  it('ignores unassigned classes', async () => {
    mount('/vn/lop-hoc-cua-toi?class=c1&tab=homework');
    expect(await screen.findByText('Xem lớp')).toBeVisible();
    expect(screen.queryByText('Giao bài tập')).toBeNull();
    fireEvent.click(screen.getByText('Xem lớp'));
    expect(screen.getByText('Học sinh')).toHaveAttribute('aria-pressed', 'true');
  });
  it.each(['en', 'vn'])('registers every existing page and dynamic route under /%s', locale => {
    expect(menuItems[0].path).toBe('/dashboard');
    for (const path of ['tao-hoat-dong', 'soan-elearning']) {
      expect(menuItems.some(item => item.path === '/' + path)).toBe(false);
      for (const suffix of ['', '/p1'])
        expect(matchRoutes(appRoutes, `/${locale}/${path}${suffix}`).at(-1).route.path).toBe('*');
    }
    const paths = ['login', 'dashboard', 'thu-vien-bai-giang', 'soan-giao-an', 'soan-giao-an/p1', 'giao-an', 'giao-an/p1/tien-do', 'lich-giang-day', 'lop-hoc-cua-toi', 'bai-tap/h1/bao-cao', 'cham-diem', 'ket-qua-hoc-tap', 'ho-so-ca-nhan', 'lop-hoc-online', 'lop-hoc-online/s1'];
    for (const path of paths) {
      const matches = matchRoutes(appRoutes, `/${locale}/${path}`);
      expect(matches.at(-1).route.path).not.toBe('*');
      expect(matches[0].route.path).toBe(`/${locale}`);
    }
  });
});
