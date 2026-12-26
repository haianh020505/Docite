import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import { AppShell } from "./components/AppShell";
import ChatPage from "./pages/ChatPage";
import DocumentsPage from "./pages/DocumentsPage";
import MembersPage from "./pages/MembersPage";
import SettingsPage from "./pages/SettingsPage";
import NotFoundPage from "./pages/NotFoundPage";
import { pageTitle } from "./lib/pageTitle";
import { useFocusAfterBusy } from "./lib/useKeepFocus";

function PageTitle() {
  const { pathname } = useLocation();
  useEffect(() => { document.title = pageTitle(pathname); }, [pathname]);
  return null;
}

export default function App() {
  useFocusAfterBusy();
  return (
    <BrowserRouter>
      <PageTitle />
      <Routes>
        {/* Landing Page */}
        <Route path="/" element={<LandingPage />} />

        {/* Authentication Page with 3 tabs */}
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

        {/* Logged-in app routes wrapped in the shared AppShell */}
        <Route path="/app" element={<Navigate to="/app/chat" replace />} />
        <Route
          path="/app/chat"
          element={
            <AppShell>
              <ChatPage />
            </AppShell>
          }
        />
        <Route
          path="/app/documents"
          element={
            <AppShell>
              <DocumentsPage />
            </AppShell>
          }
        />
        <Route
          path="/app/members"
          element={
            <AppShell>
              <MembersPage />
            </AppShell>
          }
        />

        <Route
          path="/app/settings"
          element={
            <AppShell>
              <SettingsPage />
            </AppShell>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}