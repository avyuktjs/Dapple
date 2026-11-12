import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Radio, Users, Copy, LogOut, Play, Music2, Crown, Check } from "lucide-react";
import type { RoomState, Track } from "../../shared/types";
import { usePlayer } from "../lib/store";
import { Artwork, Empty } from "../components/ui";

const EMOJI = ["🔥", "❤️", "😂", "🎉", "👏", "🤯"];

const randomCode = () =>
  Array.from({ length: 5 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");

export default function RoomPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState("");

  if (!code) {
    return (
      <div className="mx-auto max-w-lg space-y-6">
        <header>
          <h1 className="text-[24px] font-semibold tracking-tight">Party rooms</h1>
          <p className="mt-1 text-[12.5px] leading-relaxed text-mute">
            Listen together in perfect sync. One host controls playback, everyone follows. Works over a
            websocket — no account, no cloud, no third party.
          </p>
        </header>

        <button
          onClick={() => navigate(`/room/${randomCode()}`)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-[13px] font-semibold text-ink transition hover:scale-[1.01]"
        >
          <Radio size={16} /> Create a room
        </button>

        <div className="rounded-xl border border-line bg-ink-2/60 p-4">
          <p className="mb-2 text-[11px] uppercase tracking-wider text-mute">Join with a code</p>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value.toLowerCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter" && input.trim()) navigate(`/room/${input.trim()}`);
              }}
              placeholder="e.g. k3m9x"
              className="flex-1 rounded-lg border border-line bg-ink px-3 py-2 text-[13px] outline-none focus:border-white/30"
            />
            <button
              onClick={() => input.trim() && navigate(`/room/${input.trim()}`)}
              className="rounded-lg bg-white/10 px-4 py-2 text-[12.5px] font-medium transition hover:bg-white/15"
            >
              Join
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-mute">
          Rooms are in-memory: they exist while someone is connected. Audio comes from each listener's own
          session, so nothing is uploaded.
        </p>
      </div>
    );
  }

  return <RoomSession code={code} />;
}

function RoomSession({ code }: { code: string }) {
  const navigate = useNavigate();
  const ws = useRef<WebSocket | null>(null);
  const [role, setRole] = useState<"host" | "guest" | null>(null);
  const [peers, setPeers] = useState(1);
  const [connected, setConnected] = useState(false);
  const [reactions, setReactions] = useState<{ id: number; emoji: string }[]>([]);
  const [copied, setCopied] = useState(false);
  const current = usePlayer((s) => s.current);
  const queue = usePlayer((s) => s.queue);

  useEffect(() => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${proto}//${location.host}/ws/room/${code}`);
    ws.current = socket;

    socket.onopen = () => setConnected(true);
    socket.onclose = () => setConnected(false);

    socket.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data as string);
      } catch {
        return;
      }
      if (msg.type === "hello") {
        const nextRole = msg.role as "host" | "guest";
        setRole(nextRole);
        usePlayer.getState().setRoom({ code, role: nextRole, peers: 1 });
      } else if (msg.type === "presence") {
        const count = Number(msg.count) || 1;
        setPeers(count);
        const room = usePlayer.getState().room;
        if (room) usePlayer.getState().setRoom({ ...room, peers: count });
      } else if (msg.type === "react") {
        const id = Date.now() + Math.random();
        setReactions((r) => [...r, { id, emoji: String(msg.emoji) }]);
        window.setTimeout(() => setReactions((r) => r.filter((x) => x.id !== id)), 2400);
      } else if (msg.type === "state") {
        const state = msg as unknown as RoomState;
        const player = usePlayer.getState();
        if (state.track && state.track.id !== player.current?.id) {
          player.play(state.track, [state.track, ...queue.filter((t) => t.id !== state.track?.id)]);
          window.setTimeout(() => usePlayer.getState().seek(state.position), 600);
        } else {
          if (Math.abs(player.position - state.position) > 2) player.seek(state.position);
          if (state.playing && !player.playing) player.toggle();
          if (!state.playing && player.playing) player.toggle();
        }
      }
    };

    return () => socket.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  /* host: publish local playback state */
  useEffect(() => {
    if (role !== "host") return;
    const send = () => {
      const s = usePlayer.getState();
      if (ws.current?.readyState !== 1) return;
      ws.current.send(
        JSON.stringify({
          type: "state",
          track: s.current,
          position: s.position,
          playing: s.playing,
        }),
      );
    };
    send();
    const unsubscribe = usePlayer.subscribe((s, prev) => {
      if (s.current?.id !== prev.current?.id || s.playing !== prev.playing) send();
    });
    const interval = window.setInterval(send, 5000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [role]);

  const react = (emoji: string) => {
    ws.current?.send(JSON.stringify({ type: "react", emoji }));
    const id = Date.now() + Math.random();
    setReactions((r) => [...r, { id, emoji }]);
    window.setTimeout(() => setReactions((r) => r.filter((x) => x.id !== id)), 2400);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/room/${code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-accent">
            <Radio size={12} />
            <span className={connected ? "live-dot" : ""}>{connected ? "Live" : "Connecting"}</span>
          </p>
          <h1 className="mt-1 font-mono text-[26px] font-semibold tracking-widest">{code}</h1>
          <p className="mt-1 flex items-center gap-3 text-[11.5px] text-mute">
            <span className="flex items-center gap-1">
              <Users size={12} /> {peers} listening
            </span>
            {role === "host" ? (
              <span className="flex items-center gap-1 text-amber-300">
                <Crown size={12} /> You control playback
              </span>
            ) : (
              <span className="text-accent-2">Following the host</span>
            )}
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => void copy()}
            className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11.5px] text-mute transition hover:text-white"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Invite"}
          </button>
          <button
            onClick={() => navigate("/room")}
            className="grid h-8 w-8 place-items-center rounded-full border border-line text-mute transition hover:text-white"
            aria-label="Leave room"
          >
            <LogOut size={13} />
          </button>
        </div>
      </header>

      <div className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-accent/15 via-ink-2 to-accent-2/10 p-5">
        {reactions.map((r) => (
          <span
            key={r.id}
            className="pointer-events-none absolute bottom-4 right-6 animate-[rise_0.4s_ease-out] text-2xl"
            style={{ animation: "rise .4s ease-out, sheet 2.4s ease-in forwards" }}
          >
            {r.emoji}
          </span>
        ))}
        {current ? (
          <div className="flex items-center gap-4">
            <Artwork src={current.artwork} alt={current.title} className="h-20 w-20 shrink-0 shadow-xl shadow-black/50" rounded="rounded-xl" />
            <div className="min-w-0">
              <p className="truncate text-[16px] font-semibold">{current.title}</p>
              <p className="truncate text-[12.5px] text-mute">{current.artist}</p>
              <p className="mt-1 text-[10.5px] uppercase tracking-wider text-mute/70">
                {role === "guest" ? "synced with host" : "hosting"}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-mute">
            <Music2 size={18} />
            <p className="text-[12.5px]">
              {role === "host" ? "Pick a track — everyone in the room will hear it." : "Waiting for the host to play something…"}
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {EMOJI.map((e) => (
            <button
              key={e}
              onClick={() => react(e)}
              className="rounded-full border border-line bg-ink/40 px-2.5 py-1 text-[15px] transition hover:scale-110 hover:bg-white/10"
            >
              {e}
            </button>
          ))}
          {role === "guest" && (
            <button
              onClick={() => {
                const s = usePlayer.getState();
                if (s.current) s.toggle();
              }}
              className="ml-auto flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[11.5px]"
            >
              <Play size={12} /> Local play/pause
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-line bg-ink-2/50 p-4">
        <p className="mb-2 text-[11px] uppercase tracking-wider text-mute">Room queue</p>
        {queue.length === 0 ? (
          <Empty title="Nothing queued" hint="The host's queue shows up here." />
        ) : (
          <ul className="space-y-1">
            {queue.slice(0, 8).map((t, i) => (
              <li key={`${t.id}-${i}`} className="flex items-center gap-2 text-[12px]">
                <span className="w-3 text-right text-[10px] text-mute">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className="truncate text-[10.5px] text-mute">{t.artist}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-mute">
        Positions resync every 5 seconds. If audio drifts, the guest player seeks back automatically — small
        gaps are normal on slow connections.
      </p>
    </div>
  );
}
