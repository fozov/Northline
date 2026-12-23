# PLAN.md — Island replica (Tauri v2 + React 19)

Основано на `SPEC.md`. Весь код пишется с нуля (clean-room): из оригинала берутся только наблюдаемые
параметры (размеры, цвета, тайминги, пружины, поведение), а не исходники. Лицензионной системы нет —
все функции, которые в оригинале открывает Pro, доступны сразу.

## Стек (как в оригинале)
- Бэкенд: Rust, `tauri 2`, `tauri-plugin-global-shortcut`, `tauri-plugin-single-instance`, `tauri-plugin-autostart`,
  `windows` (Win32 + WinRT: GSMTC, Core Audio, OCR), `rusqlite` (bundled), `serde`, `reqwest`, `clipboard-master`, `arboard`, `image`.
- Фронтенд: React 19, Vite (multi-page: `index.html`, `settings.html`, `overlay.html`), Tailwind CSS v4,
  `motion` (Framer Motion), `zustand`, `lucide-react`.

## Структура
```
island-replica/
  package.json, vite.config.ts, index.html, settings.html, overlay.html
  src/            # фронтенд
    ipc.ts  store.ts  geometry.ts  theme.css
    island/Island.tsx  Pill.tsx  Peek.tsx  Liquid.tsx  Expanded.tsx  Palette.tsx
    tabs/Home.tsx Clipboard.tsx Shelf.tsx Text.tsx Chat.tsx Note.tsx Weather.tsx Controls.tsx
    settings/Settings.tsx   overlay/Overlay.tsx
  src-tauri/
    src/main.rs db.rs settings.rs window.rs tray.rs hotkeys.rs media.rs audio.rs
        clipboard.rs shelf.rs launcher.rs palette.rs capture.rs ocr.rs ai.rs weather.rs controls.rs
```

## Порядок разработки
1. **Базовое окно и физика**: окно `main` 760×428, прозрачное, topmost, без панели задач, `WS_EX_NOACTIVATE`;
   поток click-through по `report_island_rect`; машина состояний режимов (§2.1.2); формулы размеров (§2.1.3–2.1.5);
   пружины (§2.3.1); стиль notch/capsule с ушками; Liquid-остров (90 узлов, §2.3.2); hover/collapse гистерезис.
2. **Трей и настройки**: меню трея (Открыть/Скрыть/Настройки/Выход), окно настроек, `Settings` в SQLite `kv`,
   событие `settings:changed`, автозапуск, глобальные хоткеи, выбор монитора, offsetX.
3. **Основные модули**: медиа GSMTC + обложка + управление; громкость/mute/колесо (`volume` peek);
   буфер обмена с историей; полка файлов (drop); текст-тулзы; заметки + таймер + напоминания;
   лаунчер; палитра команд (приложения Start Menu, команды, калькулятор); центр управления (яркость WMI, тема, питание, батарея, нагрузка);
   скриншоты области/экрана + пипетка + QR.
4. **Функции уровня Pro (сразу включены)**: погода (Nominatim + MET Norway, иконка в пилюле), ИИ-чат (OpenAI-совместимый SSE,
   `cli:claude`/`cli:codex`), ИИ-действия в тексте, OCR через `Windows.Media.Ocr`, персонажи.
5. **Сборка**: `npm run tauri build` → `src-tauri/target/release/island.exe`, smoke-запуск.

## Честная оценка объёма
Оригинал — 32 модуля Rust и ~180 IPC-команд. В рамках этой сессии реализуется ядро из пп. 1–4;
модули, требующие отдельной большой работы (запись экрана MP4/GIF, телефон по Wi-Fi, агенты, Web-AI, VPN-детектор 18 клиентов,
31 процедурный персонаж, редактор разметки, диктовка), идут следующими итерациями и перечислены в отчёте.
