import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Show, useAuth, useClerk, useUser } from "capacitor-clerk";
import { AuthView } from "capacitor-clerk/native";
import {
  Home,
  Search,
  LibraryBig,
  SlidersHorizontal,
  CircleUserRound,
} from "lucide-react";
import { usePlayer } from "../lib/store";
import { UpdatePrompt } from "./UpdatePrompt";
import { MiniPlayer } from "./MiniPlayer";
import { NowPlaying } from "./NowPlaying";
import { setTokenGetter } from "../lib/auth";
import { CLERK_ENABLED, clerkFailed } from "../lib/clerk";

const nav = [
  { to: "/", label: "Home", icon: Home },
  { to: "/search", label: "Search", icon: Search },
  { to: "/library", label: "Library", icon: LibraryBig },
  { to: "/settings", label: "You", icon: CircleUserRound },
];

const isNative = Capacitor.isNativePlatform();

function OfflineBadge() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div className="fixed bottom-24 right-4 z-[70] rounded-full border border-white/10 bg-black/80 px-3 py-1.5 text-[11px] text-white/75 backdrop-blur md:bottom-6 md:right-6">
      Offline · playing saved music
    </div>
  );
}

function AuthCornerInner({ className = "" }: { className?: string }) {
  const { openSignIn, openUserProfile } = useClerk();
  const { user } = useUser();
  return (
    <div className={className}>
      <Show when="signed-out">
        {isNative ? (
          <AuthView mode="signInOrUp" />
        ) : (
          <button
            onClick={() => void openSignIn()}
            className="rounded-full bg-white px-4 py-1.5 text-[12px] font-semibold text-ink transition hover:bg-white/90 active:scale-95"
          >
            Log in
          </button>
        )}
      </Show>
      <Show when="signed-in">
        <button
          onClick={() => void openUserProfile()}
          className="grid h-8 w-8 place-items-center overflow-hidden rounded-full ring-1 ring-white/20 transition hover:ring-white/40 md:h-9 md:w-9"
          aria-label="Account"
        >
          {user?.imageUrl ? (
            <img src={user.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <CircleUserRound size={18} />
          )}
        </button>
      </Show>
    </div>
  );
}

function AuthCorner({ className = "" }: { className?: string }) {
  if (!CLERK_ENABLED || clerkFailed()) return null;
  return <AuthCornerInner className={className} />;
}

/** Nav icon that becomes the signed-in user's avatar, with the normal
    person glyph as the signed-out/loading fallback. */
function NavUserIcon({ size = 18, active = false }: { size?: number; active?: boolean }) {
  if (!CLERK_ENABLED || clerkFailed()) return <CircleUserRound size={size} strokeWidth={active ? 2 : 1.7} />;
  return <ClerkNavAvatar size={size} active={active} />;
}

function ClerkNavAvatar({ size, active }: { size: number; active: boolean }) {
  const { user } = useUser();
  const image = user?.imageUrl;
  if (image) {
    return (
      <img
        src={image}
        alt=""
        draggable={false}
        className={`rounded-full object-cover ${active ? "ring-2 ring-white/65" : "ring-1 ring-white/20"}`}
        style={{ width: size + 2, height: size + 2 }}
      />
    );
  }
  return <CircleUserRound size={size} strokeWidth={active ? 2 : 1.7} />;
}

/** Installs the Clerk session-token getter for API calls (no-op when signed out). */
function AuthTokenSync() {
  const { getToken, isSignedIn } = useAuth();
  const loadLibrary = usePlayer((s) => s.loadLibrary);
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;
  const mounted = useRef(false);
  useEffect(() => {
    if (clerkFailed()) return;
    setTokenGetter(isSignedIn ? () => tokenRef.current() : null);
    // Layout already loads the library on mount. Reload it whenever Clerk
    // resolves or the session changes, otherwise a late sign-in leaves the
    // store showing the anonymous library until a full page refresh.
    if (!mounted.current) {
      mounted.current = true;
    } else if (isSignedIn !== undefined) {
      void loadLibrary();
    }
    return () => setTokenGetter(null);
  }, [isSignedIn, loadLibrary]);
  return null;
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
      <OfflineBadge />
      {CLERK_ENABLED && !clerkFailed() ? <AuthTokenSync /> : null}
      <aside className="side-rail fixed inset-y-0 left-0 z-30 hidden w-[78px] flex-col items-center py-4 md:flex">
        <button onClick={() => navigate("/")} className="group relative mt-1 grid h-11 w-11 place-items-center overflow-hidden rounded-2xl ring-1 ring-white/10 transition hover:ring-white/25" aria-label="Dapple Music home">
          <img src="/icon.png" alt="Dapple Music" className="h-full w-full object-cover transition duration-300 group-hover:scale-110" />
        </button>
        <nav className="my-auto flex flex-col items-center gap-2">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              title={label}
              aria-label={label}
              className={({ isActive }) =>
                `rail-item group relative flex h-[56px] w-[56px] flex-col items-center justify-center rounded-2xl transition-all duration-200 ${
                  isActive ? "active" : "hover:bg-white/[0.04]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`grid h-8 w-8 place-items-center rounded-lg transition-colors duration-150 ${isActive ? "bg-white/12 text-white" : "text-zinc-500 group-hover:text-zinc-300"}`}>
                    {to === "/settings" ? <NavUserIcon size={18} active={isActive} /> : <Icon size={18} strokeWidth={isActive ? 2 : 1.7} />}
                  </span>
                  <span className={`mt-1 text-[9px] font-semibold tracking-wide ${isActive ? "text-white" : "text-zinc-500 group-hover:text-zinc-400"}`}>
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mb-1 flex flex-col items-center">
          <NavLink
            to="/settings"
            title="Settings"
            aria-label="Settings"
            className={({ isActive }) =>
              `grid h-10 w-10 place-items-center rounded-xl transition ${
                isActive ? "bg-white/10 text-white" : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200"
              }`
            }
          >
            <SlidersHorizontal size={18} />
          </NavLink>
        </div>
      </aside>

      {/* top bar (mobile) */}
      <header className="glass sticky top-0 z-20 flex items-center justify-between px-4 py-3 md:hidden">
        <button onClick={() => navigate("/")} className="flex items-center gap-2">
          <img src="/icon.png" alt="Dapple Music" className="h-7 w-7 rounded-md object-cover" />
          <span className="text-[14px] font-semibold tracking-tight">Dapple Music</span>
        </button>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/search")} className="text-mute" aria-label="Search">
            <Search size={19} />
          </button>
          {!onProfilePage && CLERK_ENABLED && !clerkFailed() && <AuthCorner />}
        </div>
      </header>

      {/* desktop auth corner */}
      {CLERK_ENABLED && !clerkFailed() && !onProfilePage && (
        <div className="fixed right-6 top-5 z-30 hidden md:block">
          <AuthCorner />
        </div>
      )}

      <main className="px-4 pb-[calc(var(--nav-h)+84px)] pt-4 md:ml-[78px] md:px-8 md:pb-24 md:pt-8">
        <UpdatePrompt />
        {children}
      </main>

      <MiniPlayer />

      {/* bottom nav (mobile only) */}
      <nav className="mobile-dock fixed bottom-0 left-0 z-30 flex h-[var(--nav-h)] w-full items-stretch px-2 md:hidden">
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              `relative flex flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold tracking-wide transition ${
                isActive ? "text-white" : "text-zinc-500"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`grid h-8 w-10 place-items-center rounded-lg transition-colors duration-150 ${isActive ? "bg-white/12 text-white" : "text-zinc-500"}`}>
                  {to === "/settings" ? <NavUserIcon size={18} active={isActive} /> : <Icon size={18} strokeWidth={isActive ? 2 : 1.7} />}
                </span>
                <span className={isActive ? "text-white" : "text-zinc-500"}>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <NowPlaying />
    </div>
  );
}
