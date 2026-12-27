import { tr, locale } from "../i18n";
import { useEffect, useRef, useState } from "react";
import { Send, Square, Trash2, Plus, Paperclip, Crop, Settings as Gear, ChevronDown, X, MessageSquare, Pin, Pencil, Check, RefreshCw } from "lucide-react";
import { useIsland, st } from "../store";
import { call, on } from "../ipc";
import { Eyes, Mascot } from "../island/Mascot";
import { resolveHoliday } from "../holiday";

interface ChatMeta {
  id: string;
  title: string;
  provider: string;
  pinned?: boolean;
  updatedAt: number;
}
interface AuthInfo {
  provider: string;
  signedIn: boolean;
  status: string;
}
interface Attachment {
  name: string;
  kind: "image" | "file";
  dataUrl?: string;
  text?: string;
}
interface Msg {
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
  error?: string;
}

const PROVIDERS = [
  { id: "gemini", name: "Gemini" },
  { id: "chatgpt", name: "ChatGPT" },
  { id: "claude", name: "Claude" },
  { id: "deepseek", name: "DeepSeek" },
];

function renderMd(raw: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const blocks: string[] = [];
  let s = raw.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const i = blocks.length;
    blocks.push(`<pre><code>${esc(code.trimEnd())}</code></pre>`);
    return `\u0000B${i}\u0000`;
  });
  s = esc(s)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1>$1</h1>");
  const lines = s.split("\n");
  const out: string[] = [];
  let inUl = false;
  for (const l of lines) {
    const m = l.match(/^\s*[-*] (.+)$/);
    if (m) {
      if (!inUl) { out.push("<ul>"); inUl = true; }
      out.push(`<li>${m[1]}</li>`);
    } else {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (l.startsWith("\u0000B") || /^<h[1-3]>/.test(l)) out.push(l);
      else if (l.trim()) out.push(`<p>${l}</p>`);
    }
  }
  if (inUl) out.push("</ul>");
  return out.join("").replace(/\u0000B(\d+)\u0000/g, (_, i) => blocks[Number(i)]);
}

function sortChats(list: ChatMeta[]) {
  return [...list].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

export function ChatTab({ standalone = false }: { standalone?: boolean }) {
  const s = useIsland((x) => x.s);
  const cursor = useIsland((x) => x.cursor);
  const [chats, setChats] = useState<ChatMeta[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [atts, setAtts] = useState<Attachment[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [provMenu, setProvMenu] = useState(false);
  const [plusMenu, setPlusMenu] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [authMap, setAuthMap] = useState<Record<string, AuthInfo>>({});
  const scroll = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadChats = async () => {
    const list = sortChats((await call<ChatMeta[]>("chat_list")) || []);
    setChats(list);
    if (!activeId && list.length > 0) setActiveId(list[0].id);
  };

  useEffect(() => {
    loadChats();
    call<Record<string, AuthInfo>>("webai_auth_status").then((m) => m && setAuthMap(m));
    const u1 = on<Attachment>("chat:attach", (a) => {
      if (a?.dataUrl) setAtts((cur) => [...cur, a]);
    });
    const u2 = on<AuthInfo>("webai:auth", (info) => {
      if (info?.provider) setAuthMap((cur) => ({ ...cur, [info.provider]: info }));
    });
    return () => { u1(); u2(); };
  }, []);

  useEffect(() => {
    if (!activeId) { setMsgs([]); return; }
    call<Msg[]>("chat_messages", { chatId: activeId }).then((m) => setMsgs(Array.isArray(m) ? m : []));
  }, [activeId]);

  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [msgs]);

  const newChat = async () => {
    const id = `c-${Date.now()}`;
    const prov = s.webaiProvider || "gemini";
    await call("chat_create", { id, title: tr("Новый чат"), provider: prov });
    setChats((cur) => sortChats([{ id, title: tr("Новый чат"), provider: prov, pinned: false, updatedAt: Date.now() }, ...cur]));
    setActiveId(id);
    setMsgs([]);
    setAtts([]);
  };

  const delChat = async (id: string) => {
    await call("chat_delete", { id });
    const next = chats.filter((c) => c.id !== id);
    setChats(next);
    if (activeId === id) setActiveId(next[0]?.id ?? null);
  };

  const togglePin = async (c: ChatMeta) => {
    const nextPin = !c.pinned;
    await call("chat_pin", { id: c.id, pinned: nextPin });
    setChats((cur) => sortChats(cur.map((x) => (x.id === c.id ? { ...x, pinned: nextPin } : x))));
  };

  const startRename = (c: ChatMeta) => {
    setEditingId(c.id);
    setEditTitle(c.title);
  };

  const saveRename = async () => {
    if (!editingId) return;
    const t = editTitle.trim();
    if (t) {
      await call("chat_rename", { id: editingId, title: t });
      setChats((cur) => cur.map((x) => (x.id === editingId ? { ...x, title: t } : x)));
    }
    setEditingId(null);
  };

  useEffect(() => {
    if (!busyId) return;
    const u1 = on<{ id: string; delta: string }>("ai:chunk", (p) => {
      if (p.id !== busyId) return;
      setMsgs((cur) => {
        const next = [...cur];
        const last = next[next.length - 1];
        if (last && last.role === "assistant") next[next.length - 1] = { ...last, content: last.content + p.delta };
        else next.push({ role: "assistant", content: p.delta });
        return next;
      });
    });
    const u2 = on<{ id: string; error?: string }>("ai:done", (p) => {
      if (p.id !== busyId) return;
      setBusyId(null);
      st().set({ aiBusy: false });
      setMsgs((cur) => {
        const next = [...cur];
        const last = next[next.length - 1];
        if (p.error) {
          if (last && last.role === "assistant" && !last.content) next[next.length - 1] = { ...last, error: p.error };
          else next.push({ role: "assistant", content: "", error: p.error });
        } else if (last?.content && activeId) {
          call("chat_save_msg", { chatId: activeId, role: "assistant", content: last.content });
          st().set({ mood: "happy" });
        }
        return next;
      });
    });
    return () => { u1(); u2(); };
  }, [busyId, activeId]);

  const send = async () => {
    const q = input.trim();
    if ((!q && atts.length === 0) || busyId) return;
    let cid = activeId;
    if (!cid) {
      cid = `c-${Date.now()}`;
      const title = (q || atts[0]?.name || tr("Новый чат")).slice(0, 32);
      await call("chat_create", { id: cid, title, provider: s.webaiProvider || "gemini" });
      setChats((cur) => sortChats([{ id: cid!, title, provider: s.webaiProvider || "gemini", pinned: false, updatedAt: Date.now() }, ...cur]));
      setActiveId(cid);
    } else if (msgs.length === 0 && q) {
      const title = q.slice(0, 32);
      call("chat_rename", { id: cid, title });
      setChats((cur) => cur.map((c) => (c.id === cid ? { ...c, title } : c)));
    }

    const userMsg: Msg = { role: "user", content: q || tr("Что на этом изображении?"), attachments: atts.length ? atts : undefined };
    const sentAtts = [...atts];
    setInput("");
    setAtts([]);
    const reqId = `chat-${Date.now()}`;
    setMsgs((cur) => [...cur, userMsg, { role: "assistant", content: "" }]);
    setBusyId(reqId);
    st().set({ aiBusy: true });
    call("chat_save_msg", { chatId: cid, role: "user", content: userMsg.content, attachments: sentAtts.length ? sentAtts : null });

    if (s.aiMode === "auth") {
      call("webai_send", { id: reqId, provider: s.webaiProvider || "gemini", prompt: userMsg.content });
    } else {
      const apiMsgs = [...msgs, userMsg].slice(-20).map((m) => {
        if (m.attachments?.some((a) => a.dataUrl)) {
          const parts: any[] = [{ type: "text", text: m.content }];
          for (const a of m.attachments) {
            if (a.dataUrl) parts.push({ type: "image_url", image_url: { url: a.dataUrl } });
          }
          return { role: m.role, content: parts };
        }
        return { role: m.role, content: m.content };
      });
      call("ai_chat", { id: reqId, messages: apiMsgs });
    }
  };

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).slice(0, 4).forEach((f) => {
      const reader = new FileReader();
      if (f.type.startsWith("image/")) {
        reader.onload = () => setAtts((cur) => [...cur, { name: f.name, kind: "image", dataUrl: String(reader.result) }]);
        reader.readAsDataURL(f);
      } else {
        reader.onload = () => setAtts((cur) => [...cur, { name: f.name, kind: "file", text: String(reader.result).slice(0, 12000) }]);
        reader.readAsText(f);
      }
    });
  };

  const curProv = PROVIDERS.find((p) => p.id === (s.webaiProvider || "gemini")) ?? PROVIDERS[0];
  const curAuth = authMap[curProv.id];
  const mascotId = s.character === "liquid" || s.character === "none" ? "gemini" : s.character;
  const holiday = resolveHoliday(s.holidaySchedule, s.holidayMode, new Date(), s.holidayRegion, s.holidayRegional);
  const mood = busyId ? "think" : "idle";

  return (
    <div className="h-full flex gap-2.5 min-h-0">
      {/* Left sidebar: chat history with pin & inline rename */}
      {sidebarOpen && (
        <div className="w-[168px] shrink-0 flex flex-col gap-1.5 border-r border-white/[0.07] pr-2 min-h-0">
          <button
            onClick={newChat}
            className="press h-8 px-2.5 rounded-xl bg-tile hover:bg-tile-hover text-[12px] font-medium flex items-center gap-1.5 shrink-0"
          >
            <Plus size={14} className="text-accent" />{tr("Новый чат")}
          </button>
          <div className="flex-1 overflow-y-auto scroll-thin flex flex-col gap-0.5">
            {chats.length === 0 && <div className="text-[11px] text-ink-3 px-2 py-3">{tr("История пуста")}</div>}
            {chats.map((c) => (
              <div
                key={c.id}
                onClick={() => editingId !== c.id && setActiveId(c.id)}
                onDoubleClick={() => startRename(c)}
                className={`group flex items-center gap-1 px-2 py-1.5 rounded-lg cursor-pointer text-[11.5px] ${c.id === activeId ? "bg-tile-hover text-ink font-medium" : "text-ink-2 hover:bg-tile"}`}
              >
                {c.pinned ? (
                  <Pin size={10} className="shrink-0 text-accent" />
                ) : (
                  <MessageSquare size={11} className="shrink-0 opacity-60" />
                )}
                {editingId === c.id ? (
                  <div className="flex items-center gap-1 flex-1 min-w-0">
                    <input
                      autoFocus
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRename();
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      onBlur={saveRename}
                      className="flex-1 min-w-0 bg-black/30 rounded px-1 py-0.5 text-[11px] outline-none"
                    />
                    <button onClick={(e) => { e.stopPropagation(); saveRename(); }} className="text-ok shrink-0"><Check size={11} /></button>
                  </div>
                ) : (
                  <>
                    <span className="truncate flex-1">{c.title}</span>
                    <div className={`flex items-center gap-0.5 shrink-0 ${c.pinned ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
                      <button title={c.pinned ? tr("Открепить") : tr("Закрепить")} className={`p-0.5 hover:text-accent ${c.pinned ? "text-accent" : "text-ink-3"}`} onClick={(e) => { e.stopPropagation(); togglePin(c); }}>
                        <Pin size={10} />
                      </button>
                      <button title={tr("Переименовать")} className="p-0.5 text-ink-3 hover:text-ink opacity-0 group-hover:opacity-100" onClick={(e) => { e.stopPropagation(); startRename(c); }}>
                        <Pencil size={10} />
                      </button>
                      <button title={tr("Удалить")} className="p-0.5 text-ink-3 hover:text-danger opacity-0 group-hover:opacity-100" onClick={(e) => { e.stopPropagation(); delChat(c.id); }}>
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main chat area */}
      <div className="flex-1 flex flex-col gap-2 min-w-0 min-h-0">
        {/* Header with provider selector & auth badge */}
        <div className="flex items-center justify-between shrink-0 relative">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={() => setSidebarOpen((o) => !o)} className="press w-6 h-6 rounded-md hover:bg-tile text-ink-3 hover:text-ink flex items-center justify-center" title={tr("История чатов")}>
              <MessageSquare size={13} />
            </button>
            <button
              onClick={() => setProvMenu((o) => !o)}
              className="press h-7 px-2.5 rounded-full bg-tile hover:bg-tile-hover text-[12px] font-medium flex items-center gap-1.5"
            >
              <span>{s.aiMode === "auth" ? curProv.name : (s.aiModel || curProv.name)}</span>
              {s.aiMode === "auth" && (
                <span className={`w-1.5 h-1.5 rounded-full ${curAuth?.signedIn ? "bg-ok" : "bg-timer"}`} title={curAuth?.status || tr("Не проверено")} />
              )}
              <span className="text-[10px] text-ink-3">{s.aiMode === "auth" ? tr("Аккаунт") : "API"}</span>
              <ChevronDown size={12} className="text-ink-3" />
            </button>
            {provMenu && (
              <div className="ctx-menu on-dark absolute left-8 top-8 z-40 p-1 w-[210px] flex flex-col gap-0.5">
                {PROVIDERS.map((p) => {
                  const a = authMap[p.id];
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        st().setS({ webaiProvider: p.id as any });
                        setProvMenu(false);
                        if (s.aiMode === "auth") call("webai_check_auth", { provider: p.id });
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] hover:bg-white/10 flex items-center justify-between ${s.webaiProvider === p.id ? "text-accent font-medium" : "text-ink"}`}
                    >
                      <span>{p.name}</span>
                      {s.aiMode === "auth" && (
                        <span className={`text-[10px] ${a?.signedIn ? "text-ok" : "text-ink-3"}`}>
                          {a?.signedIn ? tr("✓ вход") : tr("не вошёл")}
                        </span>
                      )}
                    </button>
                  );
                })}
                <div className="h-[1px] bg-white/10 my-0.5" />
                <button
                  onClick={() => {
                    call("webai_login", { provider: curProv.id });
                    setProvMenu(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11.5px] text-ok hover:bg-white/10"
                >
                  {tr("Войти в")} {curProv.name}…
                </button>
                <button
                  onClick={() => {
                    call("webai_check_auth", { provider: curProv.id });
                    setProvMenu(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11.5px] text-ink-2 hover:bg-white/10 flex items-center gap-1.5"
                >
                  <RefreshCw size={11} />{tr("Проверить вход")}
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {msgs.length > 0 && (
              <div className="scale-[0.66] -mx-1">
                {mascotId === "eyes" ? (
                  <Eyes mood={mood} cursor={cursor} cx={34} beat={0} holiday={holiday} />
                ) : (
                  <Mascot id={mascotId} mood={mood} cursor={cursor} cx={16} beat={0} holiday={holiday} />
                )}
              </div>
            )}
            <button title={tr("Настройки ИИ")} className="press w-7 h-7 rounded-full hover:bg-tile flex items-center justify-center text-ink-3 hover:text-ink" onClick={() => { call("open_settings", { page: "ai" }); if (!standalone) st().close(); }}>
              <Gear size={13} />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div ref={scroll} className="flex-1 overflow-y-auto scroll-thin flex flex-col gap-2 pr-1">
          {msgs.length === 0 && (
            <div className="m-auto text-center text-[12px] text-ink-3 max-w-[320px] flex flex-col items-center gap-3 pb-2">
              {/* Big mascot avatar placed right above "Чем помочь?" */}
              <div className="scale-[1.75] my-2 flex items-center justify-center">
                {mascotId === "eyes" ? (
                  <Eyes mood={mood} cursor={cursor} cx={34} beat={0} holiday={holiday} />
                ) : (
                  <Mascot id={mascotId} mood={mood} cursor={cursor} cx={16} beat={0} holiday={holiday} />
                )}
              </div>
              <div className="text-ink font-semibold text-[16px] leading-tight">{tr("Чем помочь?")}</div>
              <div className="leading-snug">
                {s.aiMode === "auth"
                  ? `${tr("Режим авторизации: ")}${curProv.name}${curAuth?.signedIn ? tr(" (✓ вход выполнен)") : tr(" (нужно войти в аккаунт)")}.`
                  : tr("Нажмите +, чтобы прикрепить фото, файл или выделить область экрана.")}
              </div>
              {s.aiMode === "auth" && !curAuth?.signedIn && (
                <div className="flex items-center gap-1.5 mt-0.5">
                  <button
                    onClick={() => call("webai_login", { provider: curProv.id })}
                    className="press h-7 px-3 rounded-full bg-accent text-black text-[11.5px] font-semibold"
                  >
                    {tr("Войти в")} {curProv.name}
                  </button>
                  <button
                    onClick={() => call("webai_check_auth", { provider: curProv.id })}
                    className="press h-7 px-2.5 rounded-full bg-tile hover:bg-tile-hover text-[11.5px] text-ink-2 flex items-center gap-1"
                  >
                    <RefreshCw size={11} />{tr("Проверить")}
                  </button>
                </div>
              )}
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed ${m.role === "user" ? "bg-accent/20 text-ink" : "bg-tile text-ink md"}`} style={{ userSelect: "text" }}>
                {m.attachments && m.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {m.attachments.map((a, k) =>
                      a.dataUrl ? <img key={k} src={a.dataUrl} className="max-h-[90px] rounded-lg object-cover" /> : <span key={k} className="text-[11px] bg-black/30 px-2 py-0.5 rounded">{a.name}</span>,
                    )}
                  </div>
                )}
                {m.role === "user" ? (
                  <div className="whitespace-pre-wrap">{m.content}</div>
                ) : m.error ? (
                  <div className="flex flex-col gap-1">
                    <div className="text-danger text-[12px]">{m.error}</div>
                    {s.aiMode === "auth" && (
                      <button className="press self-start h-6 px-2.5 rounded-lg bg-white/15 text-[11px] text-ink" onClick={() => call("webai_login", { provider: curProv.id })}>
                        {tr("Открыть окно входа (")}{curProv.name})
                      </button>
                    )}
                  </div>
                ) : m.content ? (
                  <div dangerouslySetInnerHTML={{ __html: renderMd(m.content) }} />
                ) : (
                  <span className="text-ink-3">{tr("Думаю…")}</span>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Attachment previews */}
        {atts.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto scroll-x-hide shrink-0">
            {atts.map((a, i) => (
              <div key={i} className="relative bg-tile rounded-lg p-1 flex items-center gap-1.5 pr-5">
                {a.dataUrl ? <img src={a.dataUrl} className="h-7 w-7 rounded object-cover" /> : <Paperclip size={12} />}
                <span className="text-[10.5px] max-w-[90px] truncate">{a.name}</span>
                <button onClick={() => setAtts((cur) => cur.filter((_, k) => k !== i))} className="absolute right-1 top-1 text-ink-3 hover:text-danger"><X size={10} /></button>
              </div>
            ))}
          </div>
        )}

        {/* Input bar with + button */}
        <div className="flex items-end gap-1.5 shrink-0 relative">
          <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
          <button
            title={tr("Прикрепить файл, фото или область экрана")}
            onClick={() => setPlusMenu((o) => !o)}
            className="press w-9 h-9 rounded-full bg-tile hover:bg-tile-hover flex items-center justify-center shrink-0 text-ink-2 hover:text-ink"
          >
            <Plus size={16} />
          </button>
          {plusMenu && (
            <div className="ctx-menu on-dark absolute left-0 bottom-11 z-40 p-1 w-[210px] flex flex-col gap-0.5">
              <button
                onClick={() => {
                  setPlusMenu(false);
                  if (standalone) {
                    call("close_chat_mini");
                    call("capture_start", { mode: "chat_attach_mini" });
                  } else {
                    st().close();
                    call("capture_start", { mode: "chat_attach" });
                  }
                }}
                className="w-full text-left px-2.5 py-2 rounded-lg text-[12px] hover:bg-white/10 flex items-center gap-2"
              >
                <Crop size={14} className="text-accent" />{tr("Выделить область экрана")}
              </button>
              <button
                onClick={() => {
                  setPlusMenu(false);
                  fileRef.current?.click();
                }}
                className="w-full text-left px-2.5 py-2 rounded-lg text-[12px] hover:bg-white/10 flex items-center gap-2"
              >
                <Paperclip size={14} className="text-ink-2" />{tr("Фото или файл с ПК")}
              </button>
            </div>
          )}
          <textarea
            rows={1}
            autoFocus
            className="field flex-1 resize-none max-h-[76px] leading-snug"
            placeholder={tr("Спросите что угодно… (Enter)")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          {busyId ? (
            <button onClick={() => call("ai_stop", { id: busyId })} className="press w-9 h-9 rounded-full bg-danger/20 text-danger flex items-center justify-center shrink-0">
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button onClick={send} disabled={!input.trim() && !atts.length} className="press w-9 h-9 rounded-full bg-accent text-black flex items-center justify-center shrink-0 disabled:opacity-35">
              <Send size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
