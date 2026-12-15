import { Suspense, lazy, useCallback, useEffect, useState, useRef } from 'react';
import type { ComponentType, RefObject } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate, Navigate, Outlet } from 'react-router-dom';
import { Monitor, Shuffle, School, Settings, LogIn, Menu, FileText, User, LogOut, ChevronDown, Image, AlertCircle, Building2, ClipboardList, ArrowRightLeft, BookOpen, X } from 'lucide-react';
import LogoSystem from './assets/Logo_System.svg';
import './index.css';
import EquipamentosPage from './pages/Equipamentos';
import EscolasPage from './pages/Escolas';
import ConfigPage from './pages/Config';
import LoginPage from './pages/Login';
import UsuariosPage from './pages/Usuarios';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import { useAppStore } from './store/useAppStore';
import api from './lib/axios';
import { isExpired } from './utils/validity';
import { APP_BUILD_VERSION, IS_DEV_ENVIRONMENT } from './services/settings';
import { getAuthToken, logout } from './services/auth';
import VersionBlockScreen from './components/VersionBlockScreen';

const MovimentacoesPage = lazy(() => import('./pages/Movimentacoes'));
const RelatoriosEquipamentosPage = lazy(() => import('./pages/RelatoriosEquipamentos'));
const RelatorioMovimentacoesPage = lazy(() => import('./pages/RelatorioMovimentacoes'));
const AuditoriaPage = lazy(() => import('./pages/Auditoria'));
const RelatorioEquipamentoPage = lazy(() => import('./pages/RelatorioEquipamento'));
const CentroMidiaPage = lazy(() => import('./pages/CentroMidia'));
const ManualSistemaPage = lazy(() => import('./pages/ManualSistema'));

// ---------- Helpers ----------
const navItems = [
  { to: '/movimentacoes', label: 'Movimentações', Icon: Shuffle },
  { to: '/escolas', label: 'Escolas', Icon: School },
  // Relatórios virou NavDropdown abaixo (Equipamentos + Movimentações)
  { to: '/auditoria', label: 'Auditoria', Icon: ClipboardList },
  { to: '/manual', label: 'Manual', Icon: BookOpen },
  { to: '/usuarios', label: 'Usuários', Icon: User },
];

const deptItems = [
  { to: '/equipamentos', label: 'Equipamentos', Icon: Monitor },
  { to: '/centro-midia', label: 'Centro de Midia', Icon: Image },
];

const relatorioItems = [
  { to: '/relatorios', label: 'Equipamentos', Icon: Monitor },
  { to: '/relatorios/movimentacoes', label: 'Movimentações', Icon: ArrowRightLeft },
];

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded px-3 py-2 ${isActive ? 'bg-white text-black' : 'text-gray-200 hover:text-white hover:bg-white/10'}`;

// Tipos de Role (frontend)
type Role = 'ADMIN' | 'GESTOR' | 'TECNICO' | 'USUARIO';
const getUserRole = (): Role => (localStorage.getItem('userRole') as Role) || 'USUARIO';
const canAccessPath = (role: Role, path: string) => {
  if (path === '/centro-midia' || path === '/auditoria') return true;
  if (role === 'ADMIN' || role === 'GESTOR') return true;
  return path !== '/config' && path !== '/usuarios';
};

// ---------- Guards / Layouts ----------
function RequireAuth() {
  const authToken = useAppStore((s) => s.authToken);
  return authToken ? <Outlet /> : <Navigate to="/login" replace />;
}

function RouteFallback() {
  return (
    <div className="rounded-lg border bg-white p-4 shadow-sm">
      <span className="text-sm text-gray-500">Carregando página...</span>
    </div>
  );
}

function RoleGuard({ allowed, children }: Readonly<{ allowed: Role[]; children: React.ReactElement }>) {
  const role = getUserRole();
  return allowed.includes(role) ? children : <Navigate to="/equipamentos" replace />;
}

function AuthLayout() {
   // Layout limpo apenas com as rotas de autenticação
   return (
     <div className="flex-1">
       <Routes>
         <Route path="/login" element={<LoginPage />} />
         <Route path="/forgot-password" element={<ForgotPassword />} />
         <Route path="/reset-password" element={<ResetPassword />} />
       </Routes>
     </div>
   );
 }

// ---------- UI Reutilizável ----------
function useOutsideDismiss(
  open: boolean,
  setClosed: () => void,
  buttonRef: RefObject<HTMLButtonElement | null>,
  panelRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    if (!open) return undefined;
    const handler = (ev: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(ev.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(ev.target as Node)
      ) {
        setClosed();
      }
    };
    const keyHandler = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setClosed();
        window.requestAnimationFrame(() => buttonRef.current?.focus());
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', keyHandler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', keyHandler);
    };
  }, [open, buttonRef, panelRef, setClosed]);
}

function NavLinks() {
  const role = getUserRole();
  const items = navItems.filter(({ to }) => canAccessPath(role, to));
  const deptChildren = deptItems.filter(({ to }) => canAccessPath(role, to));
  const relChildren = relatorioItems.filter(({ to }) => canAccessPath(role, to));
  const mainItems = items.filter(({ to }) => to !== '/usuarios');
  const userItem = items.find(({ to }) => to === '/usuarios');
  return (
    <>
      {deptChildren.length > 0 && (
        <NavDropdown label="Departamentos" Icon={Building2} items={deptChildren} />
      )}
      {mainItems.map(({ to, label, Icon }) => (
        <NavLink key={to} to={to} className={navClass}>
          <Icon className="h-4 w-4" strokeWidth={1.75} />
          <span>{label}</span>
        </NavLink>
      ))}
      {relChildren.length > 0 && (
        <NavDropdown label="Relatórios" Icon={FileText} items={relChildren} />
      )}
      {userItem && (
        <NavLink to={userItem.to} className={navClass}>
          <userItem.Icon className="h-4 w-4" strokeWidth={1.75} />
          <span>{userItem.label}</span>
        </NavLink>
      )}
    </>
  );
}

function UserDropdown({
  userName,
  userEmail,
  onLogout,
  hasWhatsNew,
  onOpenWhatsNew,
}: Readonly<{
  userName: string;
  userEmail: string;
  onLogout: () => void;
  hasWhatsNew: boolean;
  onOpenWhatsNew: () => void;
}>) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const role = getUserRole();
  const fecharUserMenu = useCallback(() => setOpen(false), []);
  useOutsideDismiss(open, fecharUserMenu, buttonRef, panelRef);

  useEffect(() => {
    if (!open) return;
    window.requestAnimationFrame(() => {
      const first = panelRef.current?.querySelector<HTMLElement>('a,button');
      first?.focus();
    });
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center space-x-2 rounded px-3 py-2 text-sm font-medium text-gray-200 transition-colors hover:bg-white/10"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? 'user-menu-panel' : undefined}
      >
        <div className="relative rounded-full p-1.5 bg-gray-700">
          <User className="h-4 w-4 text-gray-300" strokeWidth={1.75} aria-hidden />
          {hasWhatsNew ? (
            <span
              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-600 ring-2 ring-black"
              aria-label="Há novidades não lidas"
            />
          ) : null}
        </div>
        <span>{userName || 'Usuário'}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={1.75} aria-hidden />
      </button>

      {open && (
        <div
          ref={panelRef}
          id="user-menu-panel"
          className="absolute right-0 mt-2 w-56 origin-top-right rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5 z-50"
          role="menu"
          aria-label="Menu do usuário"
        >
          <div className="py-1">
            <div className="px-4 py-3 border-b border-gray-100">
              <p className="text-sm font-medium text-gray-900">{userName || 'Usuário'}</p>
              <p className="text-xs text-gray-500">{userEmail || 'email@exemplo.com'}</p>
            </div>

            {(role === 'ADMIN' || role === 'GESTOR') && (
              <NavLink
                to="/config"
                role="menuitem"
                className={({ isActive }) =>
                  `flex items-center space-x-3 px-4 py-2 text-sm transition-colors ${
                    isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'
                  }`
                }
                onClick={() => setOpen(false)}
              >
                <Settings className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                <span>Configurações</span>
              </NavLink>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenWhatsNew();
                setOpen(false);
              }}
              className="flex w-full items-center space-x-3 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <AlertCircle className={`h-4 w-4 ${hasWhatsNew ? 'text-red-600' : 'text-gray-600'}`} strokeWidth={1.75} aria-hidden />
              <span>Novidades</span>
              {hasWhatsNew ? <span className="ml-auto text-red-600 font-bold">!</span> : null}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onLogout();
                setOpen(false);
              }}
              className="flex w-full items-center space-x-3 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              <span>Sair</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Header({
  onOpenMobile,
  openMobile,
  showUser,
  userName,
  userEmail,
  onLogout,
  hasWhatsNew,
  onOpenWhatsNew,
  version,
  expiredCount,
  maintenanceCount,
  discardedCount,
}: Readonly<{
  onOpenMobile: () => void;
  openMobile: boolean;
  showUser: boolean;
  userName: string;
  userEmail: string;
  onLogout: () => void;
  hasWhatsNew: boolean;
  onOpenWhatsNew: () => void;
  version: string;
  expiredCount: number;
  maintenanceCount: number;
  discardedCount: number;
}>) {
  return (
    <header role="banner" className="bg-black text-white px-6 py-4">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:rounded focus:bg-white focus:px-3 focus:py-1 focus:text-black focus:outline-none focus:ring-2 focus:ring-blue-500">
        Pular para o conteúdo principal
      </a>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-6">
          <a href="/" className="flex items-center gap-3" aria-label="Página inicial 7Inventory">
            <img src="/header-logo.svg" alt="" className="h-14 w-14" aria-hidden />
            <span className="sr-only">7Inventory</span>
          </a>
          <span className="inline-flex items-center rounded bg-white/10 px-2 py-0.5 text-xs text-gray-300" aria-label={`Versão ${version} do sistema`}>v{version}</span>
          {IS_DEV_ENVIRONMENT && (
            <span className="inline-flex items-center rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800 font-bold border border-amber-300 ml-1" aria-label="Ambiente de desenvolvimento">
              DESENVOLVIMENTO
            </span>
          )}
          <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-4">
            <NavLinks />
          </nav>
        </div>
        <div className="flex items-center gap-4">
          <div
            className="relative flex items-center mr-2"
            title={discardedCount > 0 ? `${discardedCount} computadores descartados` : 'Nenhum computador descartado'}
            aria-label={discardedCount > 0 ? `${discardedCount} computadores descartados` : 'Nenhum computador descartado'}
          >
            <span className={`material-symbols-outlined transition-colors duration-500 ${discardedCount > 0 ? 'text-yellow-500' : 'text-green-500'}`} style={{ fontSize: '28px' }} aria-hidden>computer_cancel</span>
            {discardedCount > 0 && (
              <span className="absolute -top-1 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white ring-2 ring-black" aria-live="polite">
                {discardedCount}
              </span>
            )}
          </div>
          <div
            className="relative flex items-center mr-2"
            title={maintenanceCount > 0 ? `${maintenanceCount} equipamentos em manutenção` : 'Nenhum equipamento em manutenção'}
            aria-label={maintenanceCount > 0 ? `${maintenanceCount} equipamentos em manutenção` : 'Nenhum equipamento em manutenção'}
          >
            <span className={`material-symbols-outlined transition-colors duration-500 ${maintenanceCount > 0 ? 'text-yellow-500' : 'text-green-500'}`} style={{ fontSize: '28px' }} aria-hidden>build</span>
            {maintenanceCount > 0 && (
              <span className="absolute -top-1 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white ring-2 ring-black" aria-live="polite">
                {maintenanceCount}
              </span>
            )}
          </div>
          {expiredCount > 0 && (
            <div
              className="relative flex items-center mr-2"
              title={`${expiredCount} equipamentos vencidos`}
              aria-label={`${expiredCount} equipamentos vencidos`}
            >
              <span className="material-symbols-outlined text-yellow-500" style={{ fontSize: '28px' }} aria-hidden>warning</span>
              <span className="absolute -top-1 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white ring-2 ring-black" aria-live="polite">
                {expiredCount}
              </span>
            </div>
          )}
          {showUser && <UserDropdown userName={userName} userEmail={userEmail} onLogout={onLogout} hasWhatsNew={hasWhatsNew} onOpenWhatsNew={onOpenWhatsNew} />}
          <button type="button" className="md:hidden rounded border px-2 py-2" onClick={onOpenMobile} aria-label="Abrir menu de navegação" aria-expanded={openMobile}>
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
    </header>
  );
}

function MobileSidebar({
  open,
  onClose,
  authToken,
  onLogout,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  authToken: string | null | undefined;
  onLogout: () => void;
}>) {
  const role = getUserRole();
  const items = navItems.filter(({ to }) => canAccessPath(role, to));
  const deptChildren = deptItems.filter(({ to }) => canAccessPath(role, to));
  const relChildren = relatorioItems.filter(({ to }) => canAccessPath(role, to));
  const mainItems = items.filter(({ to }) => to !== '/usuarios');
  const userItem = items.find(({ to }) => to === '/usuarios');
  const location = useLocation();
  const isDeptActive = deptChildren.some(({ to }) => location.pathname.startsWith(to));
  const isRelActive = relChildren.some(({ to }) => location.pathname === to || location.pathname.startsWith(to + '/'));
  const sidebarRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return;
    const dialog = sidebarRef.current;
    if (!dialog) return;
    window.requestAnimationFrame(() => {
      dialog.showModal();
      const first = dialog.querySelector<HTMLElement>('a,button');
      first?.focus();
    });
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <dialog
      ref={sidebarRef}
      className="m-0 border-0 p-0 bg-transparent max-w-none max-h-none w-screen h-screen fixed inset-0 md:hidden backdrop:bg-black/50 z-40"
      aria-label="Menu de navegação"
      onCancel={onClose}
      onClose={onClose}
    >
      <div className="relative w-full h-full flex justify-start">
        <button
          type="button"
          aria-label="Fechar menu de navegação"
          onClick={onClose}
          tabIndex={-1}
          className="absolute inset-0 m-0 border-0 p-0 bg-transparent cursor-default"
        />
      <aside
        className="relative z-10 flex h-full w-64 flex-col bg-black text-white"
      >
        <div className="flex items-center justify-between px-4 py-4 text-sm font-semibold">
          <span className="font-advent">7inventory</span>
          <button type="button" className="rounded bg-white/10 px-2 py-1" onClick={onClose} aria-label="Fechar menu de navegação">
            Fechar
          </button>
        </div>
        <nav aria-label="Navegação secundária (menu móvel)" className="space-y-1 px-2 flex-1">
          {deptChildren.length > 0 && (
            <div className="mb-2">
              <div className={navClass({ isActive: isDeptActive })}>
                <Building2 className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                <span>Departamentos</span>
              </div>
              <div className="ml-6 mt-1 space-y-1">
                {deptChildren.map(({ to, label, Icon }) => (
                  <NavLink key={to} to={to} className={navClass} onClick={onClose}>
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          )}
          {mainItems.map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} className={navClass} onClick={onClose}>
              <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              <span>{label}</span>
            </NavLink>
          ))}
          {relChildren.length > 0 && (
            <div className="mb-2">
              <div className={navClass({ isActive: isRelActive })}>
                <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                <span>Relatórios</span>
              </div>
              <div className="ml-6 mt-1 space-y-1">
                {relChildren.map(({ to, label, Icon }) => (
                  <NavLink key={to} to={to} className={navClass} onClick={onClose}>
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          )}
          {userItem && (
            <NavLink to={userItem.to} className={navClass} onClick={onClose}>
              <userItem.Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              <span>{userItem.label}</span>
            </NavLink>
          )}
        </nav>
        <div className="px-2 pb-4 pt-2">
          {authToken ? (
            <button
              type="button"
              className="w-full flex items-center gap-2 rounded bg-white px-3 py-2 text-black hover:opacity-90 text-sm"
              onClick={onLogout}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              <span>Sair</span>
            </button>
          ) : (
            <NavLink to="/login" className="flex items-center gap-2 rounded px-3 py-2 text-sm text-gray-200 hover:text-white hover:bg-white/10">
              <LogIn className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              <span>Login</span>
            </NavLink>
          )}
        </div>
      </aside>
      </div>
    </dialog>
  );
}

type WhatsNewSection = {
  category: string;
  items: string[];
};

function groupWhatsNewItems(items: string[]): WhatsNewSection[] {
  const sections: WhatsNewSection[] = [];
  const byCategory = new Map<string, WhatsNewSection>();
  for (const item of items) {
    const separator = item.indexOf(':');
    const hasCategory = separator > 0 && separator <= 40;
    const category = hasCategory ? item.slice(0, separator).trim() : 'Atualizações';
    const text = hasCategory ? item.slice(separator + 1).trim() : item;
    let section = byCategory.get(category);
    if (!section) {
      section = { category, items: [] };
      byCategory.set(category, section);
      sections.push(section);
    }
    if (text) section.items.push(text);
  }
  return sections;
}

function WhatsNewModal({ open, onClose, version, items }: Readonly<{ open: boolean; onClose: () => void; version: string; items: string[] }>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeNotifiedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    closeNotifiedRef.current = false;
    const dialog = dialogRef.current;
    if (!dialog) return;
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let opened = false;
    const frame = window.requestAnimationFrame(() => {
      if (!dialog.open) dialog.showModal();
      opened = true;
      closeButtonRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (opened) {
        const trigger = triggerRef.current;
        window.requestAnimationFrame(() => {
          if (trigger?.isConnected) trigger.focus();
        });
      }
    };
  }, [open]);

  function handleClose() {
    if (closeNotifiedRef.current) return;
    closeNotifiedRef.current = true;
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    onClose();
  }

  if (!open) return null;
  const sections = groupWhatsNewItems(items);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="whatsnew-title"
      aria-describedby="whatsnew-desc"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      onClose={handleClose}
      className="fixed inset-0 z-[100] m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent"
    >
      <div className="relative flex h-full w-full items-center justify-center p-3 sm:p-6">
        <div
          aria-hidden="true"
          onClick={handleClose}
          className="absolute inset-0 bg-slate-900/50"
        />
        <div
          role="document"
          className="relative z-10 flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
            <div className="min-w-0">
              <h3 id="whatsnew-title" className="text-lg font-semibold text-gray-900">Novidades na versão {version}</h3>
              <p id="whatsnew-desc" className="text-xs text-gray-500">Veja o que foi atualizado</p>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={handleClose}
              aria-label="Fechar novidades da versão"
              className="shrink-0 rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-1"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="whatsnew-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            <div className="space-y-5">
              {sections.map((section) => (
                <section key={section.category} aria-label={section.category}>
                  <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    <span className="h-1.5 w-1.5 rounded-full bg-gray-900" aria-hidden="true" />
                    {section.category}
                  </h4>
                  <ul className="space-y-2 text-sm text-gray-700">
                    {section.items.map((text, index) => (
                      <li key={`${section.category}-${index}`} className="flex gap-2 leading-relaxed">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gray-400" aria-hidden="true" />
                        <span className="min-w-0 break-words">{text}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-200 bg-gray-50 px-5 py-3">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2"
            >
              Entendi
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

// ---------- App ----------
export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const authToken = useAppStore((s) => s.authToken);
  const setAuthTokenState = useAppStore((s) => s.setAuthTokenState);

  const [mobileOpen, setMobileOpen] = useState(false);

  const userName = localStorage.getItem('userName') || '';
  const userEmail = localStorage.getItem('userEmail') || '';

  const isAuthRoute = ['/login', '/forgot-password', '/reset-password'].includes(location.pathname);

  // rolagem ao topo on route change
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // fecha sidebar mobile na troca de rota
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Lida com expiração de sessão (evento enviado pelo interceptor axios)
  // O interceptor já dispara o toast, limpa o storage e agenda location.href para /login.
  // Este handler apenas sincroniza o Zustand state para 'authToken = vazio' e evita re-render
  // de layouts protegidos (que gerariam tela branca) antes do hard-reload para /login.
  useEffect(() => {
    const onSessionExpired = () => {
      setAuthTokenState('');
    };
    const target = globalThis.window ?? globalThis;
    target.addEventListener?.('auth:session-expired', onSessionExpired);
    return () => {
      target.removeEventListener?.('auth:session-expired', onSessionExpired);
    };
  }, [setAuthTokenState]);

  const expiredCount = useAppStore((state) => state.expiredCount);
  const setExpiredCount = useAppStore((state) => state.setExpiredCount);
  const maintenanceCount = useAppStore((state) => state.maintenanceCount);
  const setMaintenanceCount = useAppStore((state) => state.setMaintenanceCount);
  const discardedCount = useAppStore((state) => state.discardedCount);
  const setDiscardedCount = useAppStore((state) => state.setDiscardedCount);

  useEffect(() => {
    const excludedPaths = ['/equipamentos', '/relatorios', '/relatorios/movimentacoes', '/auditoria', '/centro-midia', '/movimentacoes', '/'];
    if (authToken && !excludedPaths.includes(location.pathname)) {
      api.get('/api/equipamentos').then((res) => {
        const list = res.data?.data || res.data || [];
        if (Array.isArray(list)) {
          const count = list.filter((item: { dataAquisicao?: string }) => isExpired(item.dataAquisicao)).length;
          setExpiredCount(count);
          const maintCount = list.filter((item: { status?: string }) => item.status === 'EM_MANUTENCAO').length;
          setMaintenanceCount(maintCount);
          const discCount = list.filter((item: { status?: string }) => item.status === 'DESCARTADO').length;
          setDiscardedCount(discCount);
        }
      }).catch(() => {});
    }
  }, [authToken, location.pathname, setExpiredCount, setMaintenanceCount, setDiscardedCount]);

  const onLogout = () => {
    // Captura o token antes de limpar o storage: logout() o usa para revogar
    // a sessão no backend. A limpeza local é imediata; a chamada segue em
    // background para não atrasar a navegação.
    const token = getAuthToken();
    setAuthTokenState('');
    navigate('/login');
    void logout(token ?? undefined);
  };

  const routeLabels: Record<string, string> = {
    '/': 'Dashboard',
    '/equipamentos': 'Gestão de Equipamentos',
    '/movimentacoes': 'Movimentações',
    '/escolas': 'Escolas',
    '/config': 'Configuração',
    '/relatorios': 'Relatórios > Equipamentos',
    '/relatorios/movimentacoes': 'Relatórios > Movimentações',
    '/auditoria': 'Auditoria de Importações',
    '/usuarios': 'Gestão de Usuários',
    '/centro-midia': 'Centro de Midia',
  };

  const whatsNewItems = [
    'Interface: a tela "Veja o que foi atualizado" ganhou rolagem interna com barra lateral, cabeçalho e rodapé fixos, fechamento por X/Esc e conteúdo agrupado por categoria.',
    'Atualização: o sistema agora verifica a compatibilidade da versão e exibe uma tela de atualização quando necessário.',
    'Infraestrutura: política de tags imutáveis e retenção das 3 últimas versões para rollback.',
    'Segurança: validação de variáveis de ambiente obrigatórias na inicialização (aplicação falha se DATABASE_URL, JWT_SECRET, CSRF_SECRET, CORS_ALLOWED_ORIGINS, APP_PUBLIC_URL, EMAIL_*, WINAUDIT_MAX_MB, PORT, NODE_ENV estiverem faltando).',
    'Segurança: política de senha forte — mínimo 8 caracteres, incluindo letras maiúsculas, minúsculas, números e caracteres especiais (@$!%*?&).',
    'Segurança: rate limiting com trustProxy em rotas críticas (/login, /recuperar-senha), prevenindo enumeração e brute force (máx. 10 e 5 tentativas por IP por minuto).',
    'Segurança: logout com invalidação de JWT (blocklist RevokedToken) — o token é revogado ao sair.',
    'Segurança: recuperação de senha retorna mensagem genérica, evitando enumeração de e-mails.',
    'Segurança (WinAudit): mitigação de risco XSS — parser usa textContent (não innerHTML), remove tags perigosas (script, iframe, object, embed), memoryStorage (arquivo só em RAM), React auto-escaping, CSP no nginx. Testes de regressão XSS automatizados.',
    'Segurança: confirmação de exclusão crítica — exige digitar "CONFIRMAR" para prosseguir.',
    'Segurança: validação de contrato de API (OpenAPI/Swagger em /api-docs + testes de contrato).',
    'Segurança: cabeçalhos de segurança HTTP (HSTS, X-Frame-Options, X-Content-Type-Options, CSP, Referrer-Policy) aplicados no nginx.conf.',
    'Segurança: banco de dados não exposto na rede — acessível apenas internamente via rede Docker.',
    'Segurança: arquivos .env removidos do versionamento Git (adicionados ao .gitignore).',
    'Backup automático: rotina semanal (domingo às 02:00) via container Debian no Portainer, com mysqldump remoto, compactação gzip e retenção de 3 meses.',
    'Backup automático: notificação por email via Gmail em caso de sucesso ou falha.',
    'Backup automático: scripts de backup e restauração disponíveis em backend/scripts/ e documentação em backend/docs/BACKUP.md.',
    'Performance: cache em memória (TTL 60s) implementado em auth.js, reduzindo drasticamente as consultas repetidas ao MySQL.',
  ];

  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const hasWhatsNew = (localStorage.getItem('lastSeenVersion') !== APP_BUILD_VERSION);
  const isEquipmentReportRoute = /^\/equipamentos\/[^/]+\/relatorio$/.test(location.pathname);
  useEffect(() => {
    if (isAuthRoute) return;
    const lastVersion = localStorage.getItem('lastSeenVersion');
    if (lastVersion !== APP_BUILD_VERSION) {
      setShowWhatsNew(true);
    }
  }, [isAuthRoute]);

  const openWhatsNew = () => setShowWhatsNew(true);
  const closeWhatsNew = () => {
    setShowWhatsNew(false);
    localStorage.setItem('lastSeenVersion', APP_BUILD_VERSION);
  };
  const canScroll = location.pathname === '/relatorios' || location.pathname === '/relatorios/movimentacoes' || isEquipmentReportRoute;

  return (
    <div className="min-h-screen flex flex-col">
      <VersionBlockScreen />
      {/* Layout Auth isolado (sem header/sidebar) */}
      {isAuthRoute ? (
        <AuthLayout />
      ) : (
        <>
          <Header
            onOpenMobile={() => setMobileOpen(true)}
            openMobile={mobileOpen}
            showUser={!!authToken}
            userName={userName}
            userEmail={userEmail}
            onLogout={onLogout}
            hasWhatsNew={hasWhatsNew}
            onOpenWhatsNew={openWhatsNew}
            version={APP_BUILD_VERSION}
            expiredCount={expiredCount}
            maintenanceCount={maintenanceCount}
            discardedCount={discardedCount}
          />
          <WhatsNewModal open={showWhatsNew} onClose={closeWhatsNew} version={APP_BUILD_VERSION} items={whatsNewItems} />
          <MobileSidebar open={mobileOpen} onClose={() => setMobileOpen(false)} authToken={authToken} onLogout={onLogout} />

          <main id="main-content" role="main" className={`flex-1 p-6 pb-20 ${canScroll ? 'overflow-auto' : 'overflow-hidden'}`} tabIndex={-1}>
            <div className="mb-4 flex items-baseline justify-between">
              <div>
                <h2 className="text-xl font-semibold">{userName ? `Bem-vindo, ${userName}` : 'Bem-vindo'}</h2>
                <p className="text-xs text-gray-500">{isEquipmentReportRoute ? 'Relatório do Equipamento' : (routeLabels[location.pathname] || 'Página')}</p>
              </div>
              <div className="flex items-center gap-4">
              </div>
            </div>

            {/* Rotas privadas protegidas por RequireAuth */}
            <Routes>
              <Route element={<RequireAuth />}>
                <Route path="/" element={<EquipamentosPage />} />
                <Route path="/equipamentos" element={<EquipamentosPage />} />
                <Route path="/equipamentos/:id/relatorio" element={<Suspense fallback={<RouteFallback />}><RelatorioEquipamentoPage /></Suspense>} />
                <Route path="/movimentacoes" element={<Suspense fallback={<RouteFallback />}><MovimentacoesPage /></Suspense>} />
                <Route path="/escolas" element={<EscolasPage />} />
                <Route path="/relatorios" element={<Suspense fallback={<RouteFallback />}><RelatoriosEquipamentosPage /></Suspense>} />
                <Route path="/relatorios/movimentacoes" element={<Suspense fallback={<RouteFallback />}><RelatorioMovimentacoesPage /></Suspense>} />
                <Route path="/auditoria" element={<Suspense fallback={<RouteFallback />}><AuditoriaPage /></Suspense>} />
                <Route path="/usuarios" element={<RoleGuard allowed={['ADMIN','GESTOR']}><UsuariosPage /></RoleGuard>} />
                <Route path="/config" element={<RoleGuard allowed={['ADMIN','GESTOR']}><ConfigPage /></RoleGuard>} />
                <Route path="/manual" element={<Suspense fallback={<RouteFallback />}><ManualSistemaPage /></Suspense>} />
                <Route path="/centro-midia" element={<Suspense fallback={<RouteFallback />}><CentroMidiaPage /></Suspense>}/>
              </Route>

              {/* Rotas de auth (fallback caso usuário acesse fora do bloco AuthLayout) */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />

              {/* Fallback */}
              <Route path="*" element={<Navigate to={authToken ? '/equipamentos' : '/login'} replace />} />
            </Routes>
          </main>
          <footer role="contentinfo" className="fixed bottom-0 left-0 right-0 bg-white border-t shadow-sm py-1 flex items-center justify-end px-6">
            {IS_DEV_ENVIRONMENT && (
              <span className="text-xs text-amber-800 bg-amber-100 px-2 py-1 rounded border border-amber-300 mr-4" role="alert">
                Ambiente de desenvolvimento - banco de dados de homologação/desenvolvimento
              </span>
            )}
            <img src={LogoSystem} alt="" aria-hidden className="h-14" />
          </footer>
        </>
      )}
    </div>
  );
}
function NavDropdown({ label, Icon, items }: Readonly<{ label: string; Icon: ComponentType<{ className?: string; strokeWidth?: number }>; items: { to: string; label: string; Icon: ComponentType<{ className?: string; strokeWidth?: number }> }[] }>) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const isGroupActive = items.some(({ to }) => location.pathname.startsWith(to));
  const fecharNavMenu = useCallback(() => setOpen(false), []);
  useOutsideDismiss(open, fecharNavMenu, buttonRef, panelRef);
  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={navClass({ isActive: isGroupActive })}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? 'nav-departamentos' : undefined}
      >
        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        <span>{label}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <div
          ref={panelRef}
          id="nav-departamentos"
          className="absolute left-0 mt-2 w-56 origin-top-left rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5 z-50"
          role="menu"
          aria-label="Departamentos"
        >
          <div className="py-1">
            {items.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                role="menuitem"
                className={({ isActive }) => `flex items-center space-x-3 px-4 py-2 text-sm transition-colors ${isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
                onClick={() => setOpen(false)}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
