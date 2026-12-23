import React from "react";
import { useState } from "react";
import { Outlet } from "react-router-dom";
import { Header } from "../components/Layout/Header.jsx";
import { Sidebar } from "../components/Layout/Sidebar.jsx";
import { PortalProvider } from "../portal/PortalContext.jsx";

export const MainLayout = () => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <PortalProvider>
      <div className="teacher-shell min-h-screen">
        <a className="teacher-skip-link" href="#teacher-main">
          Đến nội dung chính
        </a>
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        <div className="lg:pl-72">
          <Header onMenu={() => setMenuOpen(true)} />
          <main id="teacher-main" tabIndex={-1} className="teacher-content">
            <div className="mx-auto max-w-[1600px] space-y-5">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </PortalProvider>
  );
};
