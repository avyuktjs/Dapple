import { useEffect } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Show, SignInButton, UserButton } from "@clerk/react";
import {
  Home,
  Search,
  Library,
  Settings,
  UserRound,
} from "lucide-react";
import { usePlayer } from "../lib/store";
import { MiniPlayer } from "./MiniPlayer";
import { NowPlaying } from "./NowPlaying";

const CLERK_ENABLED = !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

const nav = [
  { to: "/", label: "Home", icon: Home },
  { to: "/search", label: "Search", icon: Search },
  { to: "/library", label: "Library", icon: Library },
  { to: "/settings", label: "Profile", icon: UserRound },
];

function AuthCorner({ className = "" }: { className?: string }) {
  if (!CLERK_ENABLED) return null;
  return (
    <div className={className}>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button className="rounded-full bg-white px-4 py-1.5 text-[12px] font-semibold text-ink transition hover:bg-white/90 active:scale-95">
            Log in
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton appearance={{ elements: { avatarBox: "h-8 w-8 md:h-9 md:w-9" } }} />
      </Show>
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const loadLibrary = usePlayer((s) => s.loadLibrary);
  const navigate = useNavigate();
  const location = useLocation();
  const onProfilePage = location.pathname === "/settings";

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  return (
    <div className="min-h-full">
      <aside className="side-rail fixed inset-y-0 left-0 z-30 hidden w-[72px] flex-col items-center py-5 md:flex">
        <button onClick={() => navigate("/")} className="overflow-hidden rounded-xl transition hover:opacity-85" aria-label="Dapple home">
          <img src="/icon.png" alt="Dapple" className="h-9 w-9 object-cover" />
        </button>
        <nav className="my-auto flex flex-col items-center gap-3">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `rail-link grid h-10 w-10 place-items-center rounded-xl transition ${
                  isActive ? "active" : ""
                }`
              }
              aria-label={label}
              title={label}
            >
              <Icon size={18} />
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-col items-center gap-3">
          <NavLink to="/settings" className="rail-link grid h-10 w-10 place-items-center rounded-xl transition" aria-label="Profile & settings" title="Profile & settings"><Settings size={18} /></NavLink>
        </div>
      </aside>

      {/* top bar (mobile) */}
      <header className="glass sticky top-0 z-20 flex items-center justify-between px-4 py-3 md:hidden">
        <button onClick={() => navigate("/")} className="flex items-center gap-2">
          <img src="/icon.png" alt="Dapple" className="h-7 w-7 rounded-md object-cover" />
          <span className="text-[14px] font-semibold tracking-tight">Dapple</span>
        </button>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/search")} className="text-mute" aria-label="Search">
            <Search size={19} />
          </button>
          {!onProfilePage && <AuthCorner />}
        </div>
      </header>

      {/* desktop auth corner */}
      {CLERK_ENABLED && !onProfilePage && (
        <div className="fixed right-6 top-5 z-30 hidden md:block">
          <AuthCorner />
        </div>
      )}

      <main className="px-4 pb-[calc(var(--nav-h)+84px)] pt-4 md:ml-[72px] md:px-8 md:pb-24 md:pt-8">
        {children}
      </main>

      <MiniPlayer />

      {/* bottom nav (mobile only) */}
      <nav className="glass fixed bottom-0 left-0 z-30 flex h-[var(--nav-h)] w-full items-stretch md:hidden">
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-medium transition ${
                isActive ? "text-white" : "text-mute"
              }`
            }
          >
            <Icon size={20} />
            {label}
          </NavLink>
        ))}
      </nav>

      <NowPlaying />
    </div>
  );
}
