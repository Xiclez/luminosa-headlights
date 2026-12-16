import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import Layout from "./components/Layout";
import Login, { ForceChangePassword } from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Agenda from "./pages/Agenda";
import Inbox from "./pages/Inbox";
import Customers from "./pages/Customers";
import Campaigns from "./pages/Campaigns";
import Team from "./pages/Team";
import Settings from "./pages/Settings";
import Media from "./pages/Media";
import "./styles.css";

function Guard() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="splash"><span className="spinner" /></div>;
  if (!user) return <Login />;
  if (user.mustChangePassword) return <ForceChangePassword />;
  const home = user.permissions.includes("dashboard.view") ? "dashboard" : "agenda";
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to={home} replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="agenda" element={<Agenda />} />
        <Route path="inbox/:id?" element={<Inbox />} />
        <Route path="customers" element={<Customers />} />
        <Route path="campaigns" element={<Campaigns />} />
        <Route path="team" element={<Team />} />
        <Route path="media/:kind?" element={<Media />} />
        <Route path="settings/:tab?" element={<Settings />} />
        <Route path="*" element={<Navigate to={home} replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename="/admin">
      <AuthProvider><Guard /></AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
