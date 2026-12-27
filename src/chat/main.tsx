import { tr, locale } from "../i18n";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { X } from "lucide-react";
import "../theme.css";
import { ChatTab } from "../tabs/Chat";
import { DEFAULTS } from "../defaults";
import { call, on } from "../ipc";
import { useIsland } from "../store";

function ChatMiniApp() {
  useEffect(() => {
    call<any>("settings_get").then((v) => {
      if (v) useIsland.setState({ s: { ...DEFAULTS, ...v }, ready: true });
    });
    const u1 = on<any>("settings:changed", (v) => {
      if (v) useIsland.setState({ s: { ...DEFAULTS, ...v } });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") call("close_chat_mini");
    };
    window.addEventListener("keydown", onKey);
    return () => {
      u1();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0c0e15] text-ink p-3.5 gap-2 border border-white/10">
      <div className="flex items-center justify-between shrink-0" data-tauri-drag-region>
        <div className="flex items-baseline gap-2 pointer-events-none">
          <span className="text-[13.5px] font-semibold">Northline AI</span>
          <span className="text-[10.5px] text-ink-3">{tr("Esc — закрыть")}</span>
        </div>
        <button
          onClick={() => call("close_chat_mini")}
          className="press w-6 h-6 rounded-full hover:bg-white/10 text-ink-3 hover:text-ink flex items-center justify-center"
          title={tr("Закрыть")}
        >
          <X size={13} />
        </button>
      </div>
      <div className="flex-1 min-h-0">
        <ChatTab standalone />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ChatMiniApp />
  </StrictMode>,
);
