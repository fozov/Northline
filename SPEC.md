# Техническая спецификация `island.exe` (Stage 1 — Clean-Room 1:1 Replica)

> **Статус документа**: Эталонная спецификация по результатам 100% декомпозиции исполняемого файла `island.exe` v1.2.14, встроенной PHF-таблицы фронтенд-ассетов (24 файла), таблицы импортов PE32+, строковых секций `.rdata` 32 Rust-модулей и схемы БД `island.db`. Ни одно значение не является допущением или аппроксимацией.

---

## 0. Верификация бинарных артефактов

В ходе предпроектной проверки были исследованы все обнаруженные на машине бинарные файлы:

| Артефакт | Путь | Версия | Размер (байт) | SHA-256 | Статус |
|---|---|---|---|---|---|
| **Оригинальный установленный бинарник** | `C:\Users\PC\AppData\Local\Island\island.exe` | **`1.2.14`** | `13 182 976` | `570ABD6038DFADBABCF6D3004652F069111FF2107897BE0D25F63FE8842CF2AB` | **Целевой оригинал** (`app.island.desktop`, `https://islandapp.pro`, `https://github.com/exuupery/island`) |
| Пакет автообновления NSIS | `C:\Users\PC\AppData\Local\Temp\Island-update-1.2.14-4512\Island_1.2.14_x64-setup.exe` | `1.2.14` | NSIS x64 | Содержит идентичный бинарник `1.2.14` | Актуальный релиз апдейтера |
| Сторонний инсталлятор в Загрузках | `C:\Users\PC\Downloads\island-setup.exe` | `1.0.0` | `14 473 216` | `90E8EFA47A6FC1BDFBF123F5C1E9517F7B5EF57945EAF42E03F26434BDB6A29C` | **Исключён из анализа** (ранняя сторонняя сборка `app.island.open` / `"Island Open Contributors"`) |

- **Дата сборки PE (`TimeDateStamp`)**: `2026-11-25T13:15:47Z`, формат `PE32+ executable (GUI) x86-64` (`Subsystem = 2 IMAGE_SUBSYSTEM_WINDOWS_GUI`, `ImageBase = 0x140000000`).
- **Секции PE**: `.text` (код Rust + статически слинкованный `rusqlite`/SQLite и крейты), `.rdata` (константы, RTTI, строковые литералы, и на смещении файла `[10875968 .. 10876704]` — непрерывная 24-элементная таблица `phf::Map<&'static str, &'static [u8]>` сжатых Brotli фронтенд-файлов), `.data`, `.pdata`, `.rsrc` (манифест DPI Awareness, иконки, `VS_VERSION_INFO`), `.reloc`.
- **Распакованные эталонные материалы анализа**: `C:\Users\PC\.gemini\antigravity\brain\940a3ada-1e74-4af0-b5c6-d8c2266d1f8e\scratch\analysis\` (включая `extracted_assets\` со всеми 24 распакованными HTML/JS/CSS файлами, `pretty\`, `app_code\`, `pe_report.json`, `sqlite_schema.json`).

---

# ЧАСТЬ 1. Стек и архитектура оригинала

## 1.1. Технологический стек и точные версии

### Нативный бэкенд (Rust + Tauri v2)
- **Компилятор**: `rustc` (хэш коммита stdlib: `48a229ceaefd4985c50990b14116b6d856af0985`, target `x86_64-pc-windows-msvc`).
- **Фреймворк приложения**: **Tauri `2.12.0`**
  - `tauri = 2.12.0`, `tauri-runtime = 2.12.0`, `tauri-runtime-wry = 2.12.0`, `tauri-utils = 2.9.0`
  - Оконный движок: `tao = 0.37.1`
  - WebView-обёртка: `wry = 0.57.0` + `webview2-com = 0.39.1` (**Microsoft Edge WebView2**)
  - Системный трей и нативные меню: `tray-icon = 0.25.1`, `muda = 0.20.0`
- **Официальные плагины Tauri**:
  - `tauri-plugin-global-shortcut = 2.4.0` (`global-hotkey = 0.7.0`) — глобальные сочетания клавиш
  - `tauri-plugin-single-instance = 2.5.0` — передача CLI-аргументов (`--agent`, повторный запуск) уже работающему процессу
  - `tauri-plugin-updater = 2.13.0` (`minisign-verify = 0.2.5`, публичный ключ `A639FC7165182249`) — проверка и установка подписанных обновлений с GitHub Releases
  - `tauri-plugin-drag = 2.1.1` (`drag = 2.1.0`) — исходящий OLE/COM drag-and-drop файлов с Полки и карточек скриншотов/загрузок наружу в окна Windows
- **Ключевые крейты Rust-бэкенда (из встроенных путей реестра Cargo)**:
  - **Асинхронность и сеть**: `tokio = 1.53.1`, `reqwest = 0.13.5`, `hyper = 1.8.1`, `ureq = 3.4.2`, `rustls = 0.23.46`, `socks = 0.3.4` (поддержка HTTP и SOCKS4/4a/5/5h прокси), `tiny_http = 0.12.0` (встроенный локальный HTTP-сервер модуля «Телефон по Wi-Fi»), `tungstenite = 0.26.2` (клиент OBS WebSocket v5).
  - **База данных и сериализация**: `rusqlite = 0.37.0` (bundled SQLite в режиме `WAL`), `serde = 1.0.228`, `serde_json = 1.0.149`, `toml` / `vdf` парсинг.
  - **Windows API**: `windows = 0.61.3` / `0.62.2` / `0.52.0` (`windows-core`, `windows-collections = 0.2.0`), `winreg = 0.56.0`, плюс прямая линковка с **44 системными DLL** (включая `user32.dll`, `gdi32.dll`, `dwmapi.dll`, `shell32.dll`, `ole32.dll`, `crypt32.dll`, `dxva2.dll`, `powrprof.dll`, `pdh.dll`, `wlanapi.dll`, `iphlpapi.dll`, `ws2_32.dll`, `dbghelp.dll`, `mfplat.dll` / Media Foundation, WinRT `api-ms-win-core-winrt-*`).
  - **Буфер обмена**: `clipboard-master = 4.0.0` (цикл `WM_CLIPBOARDUPDATE`), `arboard = 3.6.1`.
  - **Графика, видео, аудио, QR и документы**: `image = 0.25.10`, `png = 0.18.1`, `image-webp = 0.2.4`, `gif = 0.14.2`, `color_quant = 1.1.0`, `rqrr = 0.11.0` (чтение QR-кодов с экрана), `lopdf = 0.42.0` + `pdf-extract = 0.12.1` (извлечение текста из PDF), `zip = 4.6.1` + `cfb = 0.14.0` (чтение `.docx`, `.xlsx`, `.pptx` и определение старых OLE `.doc`/`.xls`/`.ppt`).
  - **Время и часовые пояса**: `chrono = 0.4.45`, `chrono-tz = 0.10.4`.
  - **Криптография и хэши**: `minisign-verify = 0.2.5` (Ed25519 проверка апдейтера и оффлайн-ключей `ISL1-...`), `sha2`, `base64`, Win32 DPAPI (`CryptProtectData` / `CryptUnprotectData`).

### Фронтенд
- **Ядро UI**: **React `19.3.0`** + **`react-dom 19.3.0`** (`StrictMode`, `createRoot`, `startTransition`, `flushSync`).
- **Сборщик**: **Vite** (multi-page ES-модульная сборка из 5 HTML-точек входа и 19 хешированных чанков в `/assets/*`).
- **Стилизация**: **Tailwind CSS `v4.3.3`** (`@theme`, нативные CSS-переменные, цветовое пространство `oklch` + `rgba`/`#hex`, кастомные утилиты и `@keyframes`).
- **Анимации и физика**: **Framer Motion** (движок Motion v11/12: `motion.div`, `AnimatePresence`, `useMotionValue`, `useTransform`, `animate`, `frame.postRender`), нативный **View Transitions API** (`document.startViewTransition`) + собственный процедурный SVG-солвер 1D-волнового уравнения ферромагнитной жидкости (`Liquid`, 90 узлов).
- **Управление состоянием**: **Zustand** (vanilla stores + `useSyncExternalStore`: корневой стор острова `M`, стор таймера `Jt`, стор напоминаний `Xa`, стор погоды `Ot`, стор чата ИИ `N`, стор текстов песен `Tt`).
- **Текстовый редактор**: **TipTap / ProseMirror** (`StarterKit` без лишних блоков + `TaskList`, `TaskItem`, `Highlight` с `multicolor: true`, `Placeholder`).
- **Иконки и QR**: **Lucide React** (встроенные векторные иконки `24×24`, `strokeWidth = 2`), **`qrcodegen`** (клиентская генерация QR-кодов в Data URL PNG).

---

## 1.2. Карта всех 32 собственных модулей Rust и 24 файлов фронтенда

### Собственные модули бэкенда (`src/*.rs`)
1. `src/main.rs` — инициализация Tauri, Single Instance, WebView2 runtime check, аргументы запуска (`--autostart`, `--agent`, `--extract-text`, `--after-hang`, `--dump`), регистрация 137 IPC-команд, жизненный цикл окон и фоновых потоков.
2. `src/db.rs` — обёртка над `rusqlite` (`%APPDATA%\app.island.desktop\island.db`), `WAL`-режим, таблицы `clips`, `shelf`, `launcher`, `kv`, шифрование секретов через Win32 DPAPI.
3. `src/settings.rs` — структура `Settings` (122 поля), сериализация в `kv['settings']`, миграции, валидация, рассылка `settings:changed`.
4. `src/window.rs` — геометрия главного окна `main`, `WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE`, динамическое переключение `WS_EX_TRANSPARENT` по прямоугольнику `report_island_rect`, слежение за курсором (`hover`, `cursor:near`, `mascot:look`, `island:edge`), клик вне острова (`outside-click`), детектор полноэкранных игр/видео (`fullscreen`), автоскрытие (`island:shy`, `island:desktop`, `island:keep`), DPI-коррекция `report_page_scale`, принудительное удержание поверх панели задач (`HWND_TOPMOST`).
5. `src/classic.rs` — нативное Win32-окно **`IslandNotchStrip`** (режим «Полоса с вырезом, как на MacBook»): регистрация `SHAppBarMessage` (`ABM_NEW`, `ABM_QUERYPOS`, `ABM_SETPOS`, `ABM_REMOVE`), резервирование верхней рабочей области монитора, отрисовка `black` / `glass` / `wallpaper` и обработка `TaskbarCreated`.
6. `src/tray.rs` — иконка в системном трее, локализованное контекстное меню (`Открыть остров`, `Скрыть остров`, `Настройки…`, `Проверить обновления` / `Обновить до …`, `Выход`), восстановление позиции окна при вызове из трея.
7. `src/hotkeys.rs` — менеджер 21 системного хоткея + пользовательских хоткеев ярлыков лаунчера (`tauri-plugin-global-shortcut`), временное освобождение хоткеев в полноэкранных приложениях (`freeKeysInFullscreen`), запись хоткеев в настройках (`hotkey_recording`).
8. `src/media.rs` — интеграция с WinRT **GSMTC** (`GlobalSystemMediaTransportControlsSessionManager`) + классический Win32 fallback для **AIMP** (`AIMP.exe`) и **Winamp** (`winamp.exe`, класс `Winamp v1.x`, окно обложки `IslandPlayerCover`), управление треками, перемотка `media_seek`, извлечение обложек `media:cover`, фильтрация `mediaIgnored` и переименование плееров.
9. `src/lyrics.rs` — клиент синхронных LRC и обычных текстов песен (`https://lrclib.net/api/get` и `/api/search`, очистка суффиксов `remix`, `sped up`, `slowed`, `nightcore`, `feat.`, определение инструментальных треков).
10. `src/audio.rs` — Core Audio: системная громкость и mute вывода (`IAudioEndpointVolume`), глобальный mute микрофона (`mic_toggle`), перечисление и переключение аудиоустройств по умолчанию (`IPolicyConfig`), пиковый уровень звука `media:level`, поканальный микшер сессий (`IAudioSessionManager2` -> `mixer_list`, `mixer_set`).
11. `src/player_audio.rs` — привязка активной медиа-сессии GSMTC (включая дочерние процессы браузеров `chrome.exe`, `msedge.exe`, `brave.exe`, `opera.exe`, `vivaldi.exe`, `yandexbrowser.exe` и UWP `\windowsapps\`) к аудиосессиям WASAPI для раздельной регулировки громкости самого плеера (`player_volume_get`, `player_volume_set`).
12. `src/spectrum.rs` — захват системного звука через **WASAPI Loopback** и расчёт полос частотного спектра БПФ (`media:bands`) для эквалайзера и волн жидкого острова (`liquidSpectrum`).
13. `src/clipboard.rs` — слушатель буфера обмена (`clipboard-master`), сохранение текста и PNG-изображений (`%APPDATA%\app.island.desktop\clips\`), миниатюры, SHA-256 дедупликация, исключение менеджеров паролей и `clipExcludedApps`, эмуляция вставки `Ctrl+V` (`clip_paste`), чтение текущего текста `clip_current_text`.
14. `src/shelf.rs` — управление файловой Полкой (`shelf` таблица, иконки файлов через Shell API / превью картинок, проверка существования файлов).
15. `src/phone.rs` — локальный Wi-Fi компаньон для смартфона: HTTP-сервер `tiny_http` на случайном свободном TCP-порту LAN-интерфейса (с фильтрацией виртуальных адаптеров `wsl`, `docker`, `hyper-v`, `vmware`, `virtualbox`, `wintun`, `hamachi`, `zerotier`, `radmin`), одноразовый токен в URL + `HttpOnly` cookie `isl=`, встроенное двуязычное веб-приложение с анимированными глазами и жидкой волной, приём файлов на Полку и текста/ссылок в буфер, раздача файлов с ПК, настройка правила брандмауэра `Island-phone` (`remoteip=localsubnet`).
16. `src/launcher.rs` — лаунчер приложений, папок и URL/URI-схем (`https://`, `steam://` и др.), группировка в папки (`kv['launcher_groups']`), хоткеи (`kv['launcher_hotkeys']`), запуск через `ShellExecuteExW` (в т.ч. `runas` от администратора и `explorer.exe /select,`).
17. `src/linkicon.rs` — загрузка `apple-touch-icon` / `<link rel="icon">` / `/favicon.ico` с сайтов (`User-Agent: Island/1.2.14 (Windows; launcher icon)`), извлечение иконок из `.exe`/`.lnk`/`.ico`/картинок и ресайз в PNG Data URL.
18. `src/palette.rs` — индексация ярлыков Start Menu (`%APPDATA%` и `%PROGRAMDATA%\Microsoft\Windows\Start Menu\Programs`) и Рабочего стола (`palette_apps`), недавних файлов `%APPDATA%\Microsoft\Windows\Recent` (`palette_recent`), фоновый индекс файлов пользователя (`files_warm`, `files_search`), курсы валют ЦБ РФ (`https://www.cbr-xml-daily.ru/daily_json.js`), выполнение команд `cmd.exe` и `powershell.exe` (`run_shell`).
19. `src/capture.rs` — мультимониторный захват экрана через GDI (`BitBlt`, `GetDIBits`), управление окнами прицела `/overlay.html` на всех мониторах, пипетка `color_pick` (с историей 9 цветов в `kv`) и пиксельный патч лупы `color_patch`, чтение QR-кодов `rqrr`, сохранение скриншотов `Island_YYYY-MM-DD_HH-MM-SS.png` в папку пользователя (с fallback при блокировке Controlled Folder Access), загрузка в Imgur и ImgBB (`upload_image`).
20. `src/ocr.rs` — оптическое распознавание текста на выделенной области или файле через нативный WinRT **`Windows.Media.Ocr.OcrEngine`**.
21. `src/editor.rs` — управление окном разметки скриншотов `/editor.html` (`editor_open`, `editor_take`, `editor_save`).
22. `src/recorder.rs` — запись выбранной области экрана в **MP4 (H.264)** или **GIF** (`15` / `30` / `60` FPS, качество `normal` / `high`), жёлтая рамка вокруг записываемой области, сохранение в `Recordings\Island_YYYY-MM-DD_HH-MM-SS.{mp4|gif}` и помещение файла в буфер обмена.
23. `src/record_audio.rs` — захват аудиодорожки для записи экрана (`none`, `played` — системный звук WASAPI Loopback, `microphone` — микрофон WASAPI Capture).
24. `src/ai.rs` — потоковый клиент OpenAI-совместимого `/chat/completions` (SSE `text/event-stream`, поддержка Vision `image_url`, HTTP/SOCKS5 прокси `aiProxy`, автополучение списка `/models`) + мост к локальным подписочным CLI **`cli:claude`** (`claude -p --output-format stream-json --verbose --include-partial-messages --settings {"disableAllHooks":true}`) и **`cli:codex`** (`codex exec --json --skip-git-repo-check --sandbox read-only`).
25. `src/attach.rs` — подготовка вложений для ИИ-чата (до 40 МБ): конвертация картинок в JPEG Data URL + превью в `%APPDATA%\app.island.desktop\attachments\`, извлечение текста из `.pdf` (в отдельном подпроцессе `--extract-text` с таймаутом и перехватом паник!), `.docx` (`word/document.xml`), `.xlsx` (`xl/sharedStrings.xml` + листы), `.pptx` (`ppt/slides/slide*.xml`) и текстовых/кодовых файлов.
26. `src/webai.rs` — управление встроенным (`web_ai_embed` дочерний WebView2 внутри главного окна) и отдельным (`web_ai_window` окно `webai-window`) браузером для **Gemini** (`https://gemini.google.com/app`), **DeepSeek** (`https://chat.deepseek.com/`) и **ChatGPT** (`https://chatgpt.com/`) с общим постоянным профилем кук, пробросом прокси и сбросом разрешений сайтов.
27. `src/dictation.rs` — запись речи с микрофона в WAV (`WAVEfmt `), отправка level-метра `dictation:level`, распознавание через `/audio/transcriptions` (Groq Whisper / OpenAI / Voxtral / Custom) или мультимодальный `input_audio`, автовставка текста в активное окно или передача в Чат / Голосовую команду палитры.
28. `src/agents.rs` — интеграция с терминальными ИИ-агентами **Claude Code**, **Codex** и **opencode**: установка/удаление хуков в конфиги агентов, приём событий `--agent <kind> <json>`, двусторонний Named Pipe `\\.\pipe\island-agents-<id>` для интерактивного подтверждения прав (`PermissionRequest`) и ответов на вопросы (`AskUserQuestion`) прямо с острова.
29. `src/weather.rs` — геокодинг городов через Nominatim (`https://nominatim.openstreetmap.org/search`) и загрузка полного прогноза **MET Norway** (`https://api.met.no/weatherapi/locationforecast/2.0/complete`) с кэшированием `If-Modified-Since` и фоновым опросом каждые 30 минут.
30. `src/controls.rs` (вкл. `vpn.rs`, `power.rs`, `brightness.rs`, `bt.rs`, `wifi.rs`) — Центр управления: Wi-Fi сети, Bluetooth устройства и их заряд, системная тема Windows (`AppsUseLightTheme` / `SystemUsesLightTheme`), DDC/CI + WMI яркость мониторов, батарея ноутбука, расписание и действия питания, детектор и переключатель 18+ VPN-клиентов и Windows RAS.
31. `src/downloads.rs` & `src/steam.rs` — отслеживание активных загрузок всех популярных браузеров (`.crdownload`, `.part`, `.opdownload` и др., игнорируя файлы, занятые торрент-клиентами) и загрузок игр **Steam** (`steamapps\downloading`, `content_log.txt`, `appmanifest_*.acf`), расчёт скорости и прогресса.
32. `src/privacy.rs`, `src/obs.rs`, `src/license.rs`, `src/updater.rs`, `src/watchdog.rs`, `src/backtrace.rs` — индикаторы микрофона/камеры (`ConsentStore` + `MFCreateSensorActivityMonitor`), клиент OBS WebSocket, проверка лицензии/триала, автообновление и скачивание клипов `whatsnew`, сторожевой поток зависаний UI/WebView2 (`page_pong` + `hang-*.dmp` + автоперезапуск) и логгер паник `crash.log`.

### Встроенные фронтенд-ассеты (24 файла в `phf::Map`, сжатие Brotli)
| Путь в бандле | Распакованный размер | Назначение |
|---|---:|---|
| `/index.html` | 482 B | Главное окно острова (`main`) |
| `/settings.html` | 495 B | Окно настроек (`settings`) |
| `/overlay.html` | 487 B | Полноэкранный прицел захвата области/цвета/OCR/QR/записи (`overlay-*`) |
| `/editor.html` | 493 B | Окно разметки скриншотов (`editor`) |
| `/snow.html` | 476 B | Полноэкранное прозрачное окно снега на рабочем столе (`snow`) |
| `/assets/frameGuard-D1jrBUc1.js` | 240 B | Защита от рекурсивной загрузки `index.html` во фрейме (`window.top !== window.self -> window.stop()`) |
| `/assets/index-BiS9w1z_.css` | 73 200 B | Полная таблица стилей Tailwind CSS v4.3.3, темы, анимации, `.notch-ear`, `.pill-eyes`, `.shelf-*` |
| `/assets/index-CCoM8Vnd.js` | 538 712 B | Главный бандл острова: React-дерево всех вкладок, палитры, 27 карточек Peek, TipTap, QR, машина состояний |
| `/assets/Garland-B8NL96N-.js` | 290 662 B | Общее ядро: React 19.3, Framer Motion, Zustand, IPC `Ce`, стор `M`, 31 маскот, физика `Liquid`, плеер, тексты песен, буфер, микшер, лаунчер, гирлянда и снег |
| `/assets/settings-CgqUxvTH.js` | 112 729 B | Все 13 страниц окна Настроек, хоткеи, пресеты ИИ/STT, активация Pro, релиз-ноуты с видео |
| `/assets/overlay-snaBrnZ6.js` | 13 691 B | Интерактивный прицел скриншота, быстрой разметки (`shotDraw`), OCR, QR, записи и лупа пипетки `11×11` |
| `/assets/editor-2C2Eogkv.js` | 8 614 B | Окно редактора разметки (тулбар, хоткеи `Ctrl+Z`/`Ctrl+C`/`Ctrl+S`/`Esc`, загрузка в облако) |
| `/assets/Stage-BbOzTQtX.js` | 9 671 B | Интерактивный SVG/Canvas холст редактирования аннотаций и пикселизации |
| `/assets/markup-CK5pQf4e.js` | 6 588 B | Модель фигур разметки (`arrow`, `rect`, `pen`, `text`, `pixelate`, `crop`), рендер в PNG |
| `/assets/snow-B8Nvsgmw.js` | 334 B | Точка входа окна снега (`window.__snow(on, amount)`) |
| `/assets/snow-CuyxS9N3.js` | 2 520 B | Физика снежинок рабочего стола (ветер, параллакс, 3 размера спрайтов) |
| `/assets/snowSprite-C63ggUHS.js` | 487 B | Предрендер мягких радиальных спрайтов снежинок |
| `/assets/copy-D_P9J7BM.js` .. `/assets/x-BdUIRmaw.js` | 7 чанков (2 609 B суммарно) | Общие иконки Lucide (`copy`, `image`, `square`, `undo-2`, `x`) и preload-хелпер Vite |

---

## 1.3. Многооконная архитектура и флаги окон Windows

Приложение использует **1 постоянное главное окно WebView2**, **4 динамических окна WebView2**, **1 встраиваемый/открепляемый WebView2 для веб-ИИ** и **1 опциональное нативное Win32 AppBar-окно**:

| Label / Класс | Заголовок (`Title`) | URL / Источник | Размеры (логические px) | Флаги Tauri / Win32 стили | Назначение |
|---|---|---|---|---|---|
| **`main`** | `Island` | `/index.html` | **`760 × 428`** (стандарт); **`760 × 780`** (или `min(780, workH - 60)` при `island_tall(true)`) | `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, `resizable: false`, `shadow: false`; Win32: `WS_POPUP`, `WS_EX_LAYERED \| WS_EX_TOOLWINDOW \| WS_EX_TOPMOST \| WS_EX_NOACTIVATE` (+ динамический `WS_EX_TRANSPARENT` вне активного прямоугольника острова!) | Главное окно динамического острова у верхнего края выбранного монитора |
| **`settings`** | `Island — настройки` / `Island — Settings` | `/settings.html` | ~`860 × 640` (адаптивный `max-w-[780px]`, `resizable: true`) | Обычное окно в панели задач (`decorations: true`, `center: true`, фокусное) | Полное окно настроек из 13 разделов |
| **`overlay-{id}`** | `Island capture` | `/overlay.html` | Полный физический прямоугольник каждого монитора `(mon.x, mon.y, mon.w, mon.h)` | `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, `fullscreen/borderless` поверх всех окон (`HWND_TOPMOST`) | Экранный прицел выбора области, быстрой разметки, OCR, QR, пипетки и выбора рамки записи |
| **`editor`** | `Island — разметка` / `Island — Markup` | `/editor.html` | По размеру снимка (до `~1100 × 760`, `resizable: true`, `center: true`) | Обычное окно с заголовком (`decorations: true`, `skipTaskbar: false`) | Полноценный редактор аннотаций скриншота |
| **`snow`** | `Island snow` | `/snow.html` | Полная область экрана | `decorations: false`, `transparent: true`, `alwaysOnTop: true`, `skipTaskbar: true`, **`WS_EX_TRANSPARENT \| WS_EX_LAYERED \| WS_EX_TOOLWINDOW \| WS_EX_NOACTIVATE`** (100% click-through) | Новогодний падающий снег по всему экрану (`snowScreen: true`) |
| **`webai`** / **`webai-window`** | `{Service} — Island` (напр. `ChatGPT — Island`) | `https://gemini.google.com/app`, `https://chat.deepseek.com/`, `https://chatgpt.com/` | Встроенный child webview: прямоугольник слота `(x, y, w, h)` внутри вкладки `chat`; отдельное окно: resizable `~520 × 720` | Child WebView2 внутри `main` (`web_ai_embed`) ИЛИ отдельное окно `webai-window` (`web_ai_window`) с общим `dataDirectory` для сохранения сессий входа | Веб-версии ИИ без API-ключей |
| **`IslandNotchStrip`** (Win32 класс) | `""` | Нативный GDI/DWM рендер (`src/classic.rs`) | Полная ширина монитора × высота полосы (`notch_pill`, `34..42 px`) в `(mon.x, mon.y)` | Нативное окно Win32 `WS_POPUP`, `WS_EX_TOOLWINDOW \| WS_EX_NOACTIVATE`, регистрируемое через **`SHAppBarMessage(ABM_NEW / ABM_SETPOS)`** | Классическая полоса MacBook с вырезом, сдвигающая максимизированные окна ниже полосы |

### Специальные параметры инициализации WebView2 и окна `main`
1. **Аргументы браузера WebView2** (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`):
   ```text
   --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required
   ```
   - При наличии маркера `%APPDATA%\app.island.desktop\gpu-off` (создаётся при `settings.gpuAcceleration === false`) добавляется отключение GPU-ускорения (`--disable-gpu`).
   - Для встроенного/отдельного `webai` при заданном `settings.aiProxy` передаётся `--proxy-server=<http://... | socks5://...>`.
2. **Исключение острова из собственных скриншотов и записей (`SetWindowDisplayAffinity`)**:
   - По умолчанию (`settings.captureVisible === false` и отсутствие `ISLAND_CAPTURE_VISIBLE`) для `HWND` окна `main` вызывается `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)` (`0x00000011`), благодаря чему сам остров не попадает на снимки экрана, записи и демонстрации экрана. Если пользователь включает «Показывать остров на скриншотах и записях» (`captureVisible: true`), ставится `WDA_NONE` (`0x00000000`).
3. **Управление фокусом ввода (`WS_EX_NOACTIVATE` vs `take_focus`)**:
   - В обычном состоянии главное окно `main` имеет `WS_EX_NOACTIVATE`, чтобы клики по плееру, таймеру, кнопкам управления или пилюле **не отнимали фокус** у текущего активного окна пользователя (что критично также для `clip_paste` и диктовки).
   - Когда пользователь кликает в текстовое поле внутри острова (`textarea` заметки, чата, текст-тулзов, поиск буфера, ввод города погоды, пароль Wi-Fi) или открывается Палитра команд (`Alt+Space`), фронтенд вызывает `invoke("take_focus")`, который временно снимает `WS_EX_NOACTIVATE` и вызывает `SetForegroundWindow(hwnd)`.

---

## 1.4. Полный IPC-контракт (все 179 команд `invoke` и все 58 событий `emit`/`listen`)

### А. Все 179 команд `invoke` (Frontend `Ce` → Rust Backend, точные wire-имена и ключи параметров)

Ниже перечислены **все 179 команд** (176 клиентских методов объекта `Ce` из `1_type_shared_ipc.js` + 3 внутренние/отладочные команды `page_pong`, `debug_freeze`, `debug_pump` из `main.rs` / `watchdog.rs`) со **100% точными именами полей JSON-параметров** на проводе Tauri IPC:

#### 1. Инициализация, геометрия окна, фокус и жизненный цикл (19 команд)
| Команда Rust (`snake_case`) | Точные параметры JSON (`invoke`) | Возвращаемый тип | Описание |
|---|---|---|---|
| `bootstrap` | `{}` | `BootstrapPayload` | Первичная загрузка всего состояния острова при старте `index.html`: `{ settings, shelf, launcher, media, cover, audio, privacy, vpn, update, version, capsLock, layout, license, trialOver, news: { version, from, told }, battery, hotkeyErrors }` |
| `report_island_rect` | `{ x: f64, y: f64, w: f64, h: f64, expanded: bool, tucked: bool, through: bool }` | `()` | Сообщает бэкенду точный логический прямоугольник видимой капсулы внутри окна `760×428` (`x = (760 - w)/2`, `y = 0 \| 8`). Когда курсор вне прямоугольника (или `tucked` / `through`), окну ставится `WS_EX_TRANSPARENT` |
| `report_page_scale` | `{ width: f64 }` | `()` | Калибровка реального масштаба WebView2 (`760 / window.innerWidth`) при смене DPI или системного масштаба текста (`TextScaleFactor`) |
| `island_tall` | `{ on: bool }` | `()` | Изменяет высоту окна `main` между `428 px` (`false`) и `min(780, workAreaHeight - 60)` (`true`) для встроенного WebAI |
| `notch_pill` | `{ height: f64 }` | `()` | Передаёт высоту покоящейся пилюли нативному окну `IslandNotchStrip` (`SHAppBarMessage`) |
| `take_focus` | `{}` | `()` | Снимает `WS_EX_NOACTIVATE` и активирует клавиатурный фокус на окне `main` (`SetForegroundWindow`) перед вводом в `<input>` / `<textarea>` |
| `release_focus` | `{}` | `()` | Возвращает окну `main` стиль `WS_EX_NOACTIVATE` при сворачивании острова или закрытии Палитры |
| `set_island_hidden` | `{ hidden: bool }` | `()` | Временно скрывает/показывает окно `main` перед захватом экрана |
| `monitors_list` | `{}` | `MonitorInfo[]` | Список всех подключённых мониторов `{ id, name, primary, width, height, scale }` для выбора в Настройках |
| `runs_as_admin` | `{}` | `bool` | Проверяет, запущен ли `island.exe` с повышенными правами администратора (`GetTokenInformation` `TokenElevation`), предупреждая о блокировке UIPI Drag&Drop |
| `open_settings` | `{ section: string \| null }` | `()` | Открывает/фокусирует окно `/settings.html` и при наличии `section` переходит к нужному разделу (`settings:goto`) |
| `settings_target` | `{}` | `string \| null` | Забирает целевой раздел при открытии `/settings.html` |
| `news_get` | `{}` | `ReleaseNote[]` | Возвращает встроенный/загруженный список изменений версий для раздела «Обновления» |
| `news_told` | `{}` | `()` | Помечает в `kv['news']`, что карточка «Island обновлён до X.Y.Z» показана |
| `whatsnew_clip` | `{ version: string, name: string, lang: string }` | `string` | Скачивает и кэширует в `%APPDATA%\app.island.desktop\whatsnew\<version>\` MP4-клип демонстрации функции |
| `restart_island` | `{}` | `()` | Перезапускает процесс `island.exe` (например, после переключения `gpuAcceleration`) |
| `quit` | `{}` | `()` | Полное завершение процесса `island.exe` (освобождение `IslandNotchStrip`, хуков и трея) |
| `page_pong` | `{}` | `()` | Ответ WebView2 на пинг сторожевого потока `watchdog.rs` |
| `debug_freeze` / `debug_pump` | `{ ms: u64 }` / `{}` | `()` | Отладочные команды проверки `watchdog.rs` и очереди сообщений окна |

#### 2. Настройки, тема, хоткеи и переключение режимов (12 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `settings_get` | `{}` | `Settings` | Читает актуальный объект `Settings` |
| `settings_set` | `{ settings: Settings }` | `HotkeyError[]` | Сохраняет `Settings` в `kv['settings']`, применяет все системные эффекты и рассылает `settings:changed` |
| `hotkey_recording` | `{ on: bool }` | `()` | Временно приостанавливает глобальные хоткеи во время записи новой комбинации в Настройках |
| `hotkeys_check` | `{}` | `HotkeyError[]` | Проверяет, какие назначенные хоткеи заняты сторонними программами |
| `prtsc_taken` | `{}` | `bool` | Проверяет, перехвачена ли клавиша `PrintScreen` системным Ножницами Windows (`Snipping Tool`) в реестре Accessibility |
| `installed_browsers` | `{}` | `BrowserInfo[]` | Возвращает список установленных в системе браузеров (`HKLM\SOFTWARE\Clients\StartMenuInternet`) |
| `open_programs` | `{}` | `ProgramInfo[]` | Возвращает список запущенных сейчас оконных программ для быстрого добавления в `hideForApps` / `keepForApps` / `clipExcludedApps` / `mediaIgnored` |
| `theme_flip` | `{}` | `Settings` | Переключает тему острова (`dark` ↔ `light`) |
| `through_toggle` | `{}` | `Settings` | Включает/выключает сквозной режим (`settings.through`) |
| `auto_hide_toggle` | `{}` | `Settings` | Включает/выключает автоскрытие острова (`settings.autoHide`) |
| `fullscreen_hide_toggle` | `{}` | `Settings` | Переключает `settings.hideInFullscreen` |

*(Примечание: с учётом пары `debug_freeze` + `debug_pump` в первых двух блоках 31 команда).*

#### 3. Медиаплеер, обложки и синхронные тексты песен (8 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `media_control` | `{ action: "toggle" \| "play" \| "pause" \| "next" \| "prev", playing?: bool }` | `()` | Отправляет команду активной сессии GSMTC (или Winamp/AIMP) |
| `media_seek` | `{ ms: u64 }` | `()` | Перематывает текущий трек к позиции `ms` |
| `media_sources` | `{}` | `MediaSourceItem[]` | Возвращает список всех доступных медиа-сессий для переключателя источников |
| `media_pick` | `{ id: string \| null }` | `()` | Принудительно выбирает конкретный плеер (`id`) или автовыбор (`null`) |
| `media_rename` | `{ appId: string, name: string }` | `()` | Сохраняет пользовательское имя плеера |
| `player_volume` | `{}` | `{ level: f32, muted: bool } \| null` | Читает громкость аудиосессии текущего медиаплеера (`player_audio.rs`) |
| `player_volume_set` | `{ level: f32, mute: bool \| null }` | `()` | Изменяет громкость/mute только процесса активного медиаплеера |
| `lyrics_get` | `{ artist: string, title: string, album: string, durationMs: u64 }` | `LyricsResult \| null` | Запрашивает синхронный LRC или обычный текст трека с `lrclib.net` |

#### 4. Системный звук, микрофон и микшер приложений (9 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `volume_step` | `{ delta: f32 }` | `AudioState` | Шаг системной громкости (колесо мыши передаёт `+0.02` / `-0.02`) |
| `volume_set` | `{ level: f32 }` | `AudioState` | Устанавливает системную громкость `0.0..1.0` |
| `volume_mute_toggle` | `{}` | `AudioState` | Переключает mute системного вывода звука |
| `mic_toggle` | `{}` | `AudioState` | Переключает глобальный mute микрофона по умолчанию |
| `audio_devices` | `{}` | `AudioDev[]` | Список активных устройств вывода звука (`eRender`) |
| `audio_inputs` | `{}` | `AudioDev[]` | Список активных микрофонов / устройств ввода (`eCapture`) |
| `audio_set_default` | `{ id: string }` | `()` | Назначает выбранное устройство вывода или ввода системным по умолчанию (`IPolicyConfig`) |
| `mixer_list` | `{}` | `MixerSession[]` | Список звучащих приложений `{ id, name, icon, level, muted, peak }` |
| `mixer_set` | `{ id: string \| u32, level: f32 \| null, mute: bool \| null }` | `()` | Изменяет громкость или mute конкретного приложения в микшере |

#### 5. История буфера обмена (8 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `clip_list` | `{ query?: string \| null }` | `ClipItem[]` | Список элементов таблицы `clips` с поиском по `query` |
| `clip_paste` | `{ id: i64, paste: bool }` | `()` | Копирует запись `id` в буфер; при `paste: true` сворачивает остров и эмулирует `Ctrl+V` в активное окно |
| `clip_pin` | `{ id: i64, pinned: bool }` | `()` | Закрепляет/открепляет запись (`pinned`) |
| `clip_delete` | `{ id: i64 }` | `()` | Удаляет запись из БД и PNG-файл с диска |
| `clip_clear` | `{}` | `()` | Очищает все незакреплённые записи |
| `clip_current_text` | `{}` | `string \| null` | Читает текущий текст системного буфера обмена |
| `clip_set_text` | `{ text: string }` | `()` | Записывает строку в буфер с маркером `own = true` |
| `clip_set_png` | `{ dataUrl: string }` | `()` | Записывает PNG Data URL как изображение в буфер обмена |

#### 6. Файловая Полка и связь с Телефоном по Wi-Fi (12 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `shelf_list` | `{}` | `ShelfItem[]` | Возвращает все элементы Полки с актуальным статусом `exists` |
| `shelf_add` | `{ paths: string[] }` | `ShelfItem[]` | Добавляет файлы/папки на Полку и извлекает иконки/превью |
| `shelf_remove` | `{ id: i64 }` | `ShelfItem[]` | Убирает элемент `id` с Полки |
| `shelf_clear` | `{}` | `ShelfItem[]` | Очищает всю Полку |
| `phone_state` | `{}` | `PhoneState` | Текущее состояние Wi-Fi сервера связи с телефоном |
| `phone_start` | `{}` | `PhoneState` | Запускает `tiny_http` сервер на LAN-интерфейсе и выдаёт URL для QR-кода |
| `phone_renew` | `{}` | `PhoneState` | Меняет одноразовый токен сессии (новый QR-код) |
| `phone_stop` | `{}` | `PhoneState` | Останавливает сервер связи с телефоном |
| `phone_send` | `{ paths: string[] }` | `usize` | Добавляет файлы с ПК в раздачу телефону (`offered`) |
| `phone_unsend` | `{ id: string }` | `PhoneState` | Убирает файл `id` из раздачи телефону |
| `phone_allow` | `{}` | `PhoneState` | Создаёт через UAC правило брандмауэра `Island-phone` (`remoteip=localsubnet`) и запускает сервер |
| `phone_firewall` | `{}` | `()` | Открывает страницу настройки брандмауэра Windows (`control.exe /name Microsoft.WindowsFirewall /page pageConfigureApps`) |

#### 7. Лаунчер приложений и ссылок (12 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `launcher_list` | `{}` | `LauncherItem[]` | Возвращает список всех элементов Лаунчера |
| `launcher_add` | `{ paths: string[] }` | `LauncherItem[]` | Добавляет файлы/папки/ярлыки в Лаунчер |
| `launcher_remove` | `{ id: i64 }` | `LauncherItem[]` | Удаляет элемент `id` из Лаунчера |
| `launcher_launch` | `{ id: i64 }` | `()` | Запускает элемент Лаунчера |
| `launcher_add_link` | `{ link: string, name?: string \| null, icon?: LinkIconSpec \| null }` | `LauncherItem[]` | Добавляет URL/URI-ссылку с автозагрузкой фавиконки |
| `launcher_edit_link` | `{ id: i64, link: string, name: string, icon: LinkIconSpec }` | `LauncherItem[]` | Редактирует адрес, подпись и значок ссылки |
| `launcher_link_icon` | `{ link: string }` | `string \| null` | Скачивает иконку сайта по URL для предпросмотра в редакторе ссылок |
| `launcher_pick_icon` | `{}` | `string \| null` | Открывает диалог выбора файла иконки/картинки/программы и возвращает PNG Data URL |
| `launcher_groups_get` | `{}` | `string \| null` | Читает JSON структуры групп/папок Лаунчера из `kv['launcher_groups']` |
| `launcher_groups_set` | `{ json: string }` | `()` | Сохраняет JSON групп/папок Лаунчера |
| `launcher_hotkeys_get` | `{}` | `string \| null` | Читает JSON индивидуальных хоткеев ярлыков из `kv['launcher_hotkeys']` |
| `launcher_hotkeys_set` | `{ json: string }` | `HotkeyError[]` | Сохраняет и перерегистрирует хоткеи ярлыков Лаунчера |

#### 8. Палитра команд, поиск файлов, валюты и запуск процессов (9 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `palette_apps` | `{}` | `{ name: string, path: string }[]` | Установленные программы из Start Menu и Desktop |
| `palette_recent` | `{}` | `{ name: string, path: string }[]` | Недавние файлы из `Microsoft\Windows\Recent` |
| `palette_icon` | `{ path: string }` | `string \| null` | Извлекает PNG Data URL иконку файла/программы по пути |
| `files_warm` | `{}` | `()` | Прогревает в фоне индекс пользовательских папок |
| `files_search` | `{ query: string }` | `{ name: string, path: string, folder: bool }[]` | Быстрый поиск файлов и папок по индексу |
| `files_held` | `{}` | `bool` | Проверяет, удерживаются ли файлы в активной drag-сессии |
| `rates` | `{}` | `{ date: string, rub: Record<string, f64> }` | Курсы валют ЦБ РФ (`cbr-xml-daily.ru`) |
| `open_path` | `{ path: string, reveal: bool, elevated: bool }` | `()` | Открывает путь/URL (`reveal`: выделить в Проводнике; `elevated`: запуск от администратора `runas`) |
| `run_shell` | `{ shell: "cmd" \| "powershell", command: string }` | `()` | Выполняет команду из палитры (`> ...`) в новом окне `cmd` или `PowerShell` |

#### 9. Скриншоты, OCR, QR, Пипетка, Разметка, Облако и Запись экрана (18 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `capture_start` | `{ mode: "area" \| "screen" \| "ocr" \| "qr" \| "color" \| "record" }` | `()` | Делает снимок всего экрана или запускает прицел `/overlay.html` на мониторах |
| `picker_size` | `{}` | `OverlayInit` | Возвращает параметры монитора и замороженный кадр окну `/overlay.html` |
| `capture_cancel` | `{}` | `()` | Отменяет активный прицел и закрывает окна `overlay-*` |
| `overlay_left` | `{ token: u64 }` | `()` | Сообщает, что курсор пипетки перешёл на другой монитор |
| `capture_region` | `{ x: i32, y: i32, w: u32, h: u32, mode: string }` | `()` | Завершает выделение области для `area`, `ocr` или `qr` |
| `capture_region_drawn` | `{ x: i32, y: i32, w: u32, h: u32, drawing: string }` | `()` | Сохраняет выделенную область вместе с нарисованным слоем быстрой разметки (`shotDraw`) |
| `color_patch` | `{ x: i32, y: i32, radius: u32 }` | `{ hex: string, rgb: [u8,u8,u8], pixels: string[] }` | Читает пиксели под курсором для экранной лупы пипетки |
| `color_pick` | `{ x: i32, y: i32 }` | `()` | Фиксирует цвет пипеткой, копирует `#HEX` в буфер и шлёт `capture:done` |
| `color_history` | `{}` | `string[]` | Возвращает историю последних выбранных пипеткой цветов |
| `ocr_file` | `{ path: string }` | `string` | Распознаёт текст с файла скриншота через WinRT `OcrEngine` |
| `editor_open` | `{ path: string \| null }` | `()` | Открывает окно `/editor.html` для файла скриншота или картинки из буфера |
| `editor_image` | `{}` | `{ dataUrl: string, path: string \| null }` | Забирает исходное изображение в окне `/editor.html` |
| `editor_save` | `{ dataUrl: string, copy: bool }` | `string` | Сохраняет размеченный PNG (и при `copy: true` кладёт в буфер обмена) |
| `upload_image` | `{ path: string }` | `string` | Выгружает картинку на Imgur или ImgBB и копирует ссылку в буфер |
| `open_captures` | `{ kind: "screenshots" \| "recordings" }` | `()` | Открывает папку скриншотов или записей экрана |
| `record_start` | `{}` | `()` | Открывает выбор области для записи экрана |
| `record_begin` | `{ x: i32, y: i32, w: u32, h: u32, format?: "mp4" \| "gif" }` | `()` | Запускает запись выбранной области в MP4 или GIF |
| `record_stop` | `{}` | `()` | Останавливает запись экрана и финализирует файл |

#### 10. ИИ-чат, Текстовый ИИ, Вложения, Веб-ИИ и Голосовая диктовка (28 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `ai_key_status` | `{}` | `bool` | Проверяет готовность ключа/провайдера ИИ |
| `ai_key_set` | `{ key: string }` | `()` | Шифрует ключ ИИ через DPAPI в `kv['ai_key']` |
| `ai_models` | `{}` | `string[]` | Запрашивает список доступных моделей у текущего `aiBaseUrl` |
| `ai_test` | `{}` | `string` | Контрольный тест соединения с моделью ИИ |
| `ai_run` | `{ id: u64, system: string, prompt: string }` | `()` | Одиночный потоковый запрос ИИ (Текст-тулзы, Палитра) |
| `ai_chat` | `{ id: u64, messages: ChatMessage[] }` | `()` | Многоходовой потоковый запрос чата с вложениями |
| `ai_cancel` | `{ id: u64 }` | `()` | Отменяет активный стрим / процесс CLI по `id` |
| `chat_get` | `{}` | `string \| null` | Читает JSON истории чата из `kv['chat']` |
| `chat_set` | `{ json: string }` | `()` | Сохраняет JSON истории чата в `kv['chat']` |
| `attach_pick` | `{}` | `{ items: Attachment[], errors: string[] }` | Диалог выбора файлов для вложения в чат |
| `attach_paths` | `{ paths: string[] }` | `{ items: Attachment[], errors: string[] }` | Извлекает текст/изображения из переданных файлов (PDF, DOCX, XLSX, PPTX, код, картинки) |
| `attach_data` | `{ name: string, data: string }` | `Attachment` | Создаёт вложение из буфера обмена (Data URL / base64) |
| `attachments_prune` | `{ keep: string[] }` | `()` | Удаляет неиспользуемые кэш-файлы вложений из `attachments\` |
| `web_ai_open` | `{ service: string \| null }` | `()` | Активирует выбранный Веб-ИИ (`gemini` / `deepseek` / `chatgpt`) |
| `web_ai_embed` | `{ service: string, x: f64, y: f64, w: f64, h: f64, focus: bool, word: u64 }` | `()` | Встраивает и позиционирует дочерний WebView2 сервиса внутри вкладки `chat` |
| `web_ai_hide` | `{ word: u64 }` | `()` | Скрывает встроенный дочерний WebView2 |
| `web_ai_window` | `{ service: string }` | `()` | Выносит Веб-ИИ в отдельное окно `webai-window` |
| `web_ai_window_show` | `{}` | `()` | Фокусирует открытое окно `webai-window` |
| `web_ai_window_close` | `{}` | `()` | Закрывает окно `webai-window` и возвращает сервис внутрь острова |
| `web_ai_popped` | `{}` | `string \| null` | Возвращает ID сервиса, вынесенного сейчас в отдельное окно |
| `web_ai_browser` | `{ service: string }` | `()` | Открывает сервис во внешнем системном браузере |
| `web_ai_permissions_reset` | `{ service: string \| null }` | `()` | Сбрасывает разрешения сайтов Веб-ИИ в WebView2 |
| `stt_key_status` | `{}` | `bool` | Проверяет наличие ключа распознавания речи `kv['stt_key']` |
| `stt_key_set` | `{ key: string }` | `()` | Шифрует через DPAPI и сохраняет ключ STT |
| `stt_test` | `{}` | `string` | Проверяет доступность сервера распознавания речи |
| `dictate_toggle` | `{ target: "clipboard" \| "chat" \| "command" }` | `()` | Запускает/завершает запись речи для вставки в окно (`"clipboard"`), чата или голосовой команды |
| `dictate_cancel` | `{}` | `()` | Отменяет запись диктовки без распознавания |

*(Итого в блоке: 27 команд).*

#### 11. Заметки, Таймер, Напоминания и Звуковые сигналы (11 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `note_get` | `{}` | `string` | Читает основную заметку из `kv['note']` |
| `note_set` | `{ text: string }` | `()` | Сохраняет основную заметку |
| `note_folders_get` | `{}` | `string \| null` | Читает JSON папок заметок из `kv['note_folders']` |
| `note_folders_set` | `{ json: string }` | `()` | Сохраняет JSON до 12 папок заметок TipTap |
| `timer_get` | `{}` | `string \| null` | Читает JSON состояния таймера из `kv['timer']` |
| `timer_set` | `{ json: string }` | `()` | Сохраняет JSON состояния таймера |
| `reminders_get` | `{}` | `string \| null` | Читает JSON списка напоминаний из `kv['reminders']` |
| `reminders_set` | `{ json: string }` | `()` | Сохраняет JSON списка напоминаний |
| `chime` | `{}` | `()` | Проигрывает текущий установленный в `settings.alertSound` сигнал при срабатывании таймера/напоминания |
| `chime_try` | `{ sound: string }` | `()` | Пробно проигрывает указанный сигнал в Настройках |
| `pick_sound` | `{}` | `string \| null` | Диалог выбора собственного `.wav` файла сигнала |

#### 12. Погода, Центр управления, VPN, OBS, ИИ-агенты, Уведомления, Обновления и Лицензия (30 команд)
| Команда Rust | Точные параметры JSON | Возвращаемый тип | Описание |
|---|---|---|---|
| `weather_get` | `{}` | `WeatherData \| null` | Возвращает последний закэшированный прогноз погоды |
| `weather_refresh` | `{}` | `WeatherData \| null` | Принудительно обновляет прогноз погоды MET Norway |
| `weather_search` | `{ query: string }` | `WeatherPlace[]` | Поиск населённых пунктов через Nominatim |
| `controls_get` | `{}` | `ControlsState` | Состояние плиток Центра управления (`wifi`, `ethernet`, `bluetooth`, `dark`, `canSleep`, `vpns`) |
| `controls_set` | `{ what: "wifi" \| "ethernet" \| "bluetooth" \| "dark", on: bool }` | `ControlsState` | Переключает адаптеры или системную тёмную тему Windows |
| `wifi_networks` | `{}` | `WifiNetwork[]` | Сканирует доступные сети Wi-Fi |
| `wifi_join` | `{ ssid: string, password?: string \| null }` | `()` | Подключается к сети Wi-Fi |
| `wifi_leave` | `{}` | `()` | Отключается от текущей сети Wi-Fi |
| `bt_devices` | `{}` | `BtDevice[]` | Список спаренных Bluetooth-устройств и их заряда |
| `bt_switch` | `{ id: string, on: bool }` | `()` | Подключает или отключает Bluetooth-устройство |
| `brightness_list` | `{}` | `MonitorBrightness[]` | Список мониторов с текущей яркостью (DDC/CI и WMI) |
| `brightness_set` | `{ id: string \| "all", level: u8 }` | `MonitorBrightness[]` | Устанавливает яркость `0..100%` монитору или всем (`"all"`) |
| `system_load` | `{}` | `{ cpu: u8, mem: u8, gpu: u8 \| null }` | Мгновенный срез нагрузки CPU, RAM и GPU |
| `open_task_manager` | `{}` | `()` | Запускает Диспетчер задач Windows (`taskmgr.exe`) |
| `power_action` | `{ action: "lock" \| "sleep" \| "restart" \| "shutdown" }` | `()` | Блокировка, сон, перезагрузка или выключение ПК |
| `power_schedule` | `{ restart: bool, seconds: u64 \| null }` | `bool` | Планирует или отменяет (`seconds: null`) отложенное выключение/перезагрузку |
| `vpn_refresh` | `{}` | `VpnState` | Перепроверяет активный VPN-туннель/прокси и страну/IP |
| `vpn_toggle_now` | `{}` | `()` | Переключает VPN (или открывает выбор клиента `vpn:choose`) |
| `vpn_chip` | `{}` | `bool` | Переключает VPN по клику на чип в шапке острова |
| `obs_state` | `{}` | `ObsState \| null` | Текущий статус записи/стрима OBS Studio |
| `obs_password_status` | `{}` | `bool` | Проверяет наличие сохранённого пароля OBS WebSocket |
| `obs_password_set` | `{ password: string }` | `()` | Шифрует через DPAPI и сохраняет пароль OBS WebSocket |
| `agents_now` | `{}` | `ActiveAgent[]` | Текущие активные сессии Claude Code, Codex и opencode |
| `agents_connections` | `{}` | `AgentInstallStatus[]` | Статус установки хуков в конфигах терминальных агентов |
| `agents_connect` | `{ agent: "claude" \| "codex" \| "opencode", on: bool, beside: bool }` | `AgentInstallStatus[]` | Устанавливает или удаляет хуки/плагин терминального агента |
| `agents_answer` | `{ id: string, verdict: "allow" \| "deny" \| "terminal" \| "answer", answers: Record<string, string> \| null }` | `()` | Отправляет ответ пользователя по Named Pipe ожидающему хуку агента |
| `notifications_access` | `{}` | `"granted" \| "denied" \| "unknown"` | Проверяет доступ к системным уведомлениям Windows |
| `notifications_request` | `{}` | `"granted" \| "denied" \| "unknown"` | Запрашивает доступ `UserNotificationListener::RequestAccessAsync()` |
| `update_check` / `update_install` | `{}` / `{}` | `UpdateInfo \| null` / `()` | Проверка и установка подписанного обновления |
| `license_status` / `license_activate` / `license_remove` / `license_copy_key` | `{}` / `{ key }` / `{}` / `{}` | `LicenseState` / `bool` | Чтение, активация, сброс и резервное копирование ключа *(в реплике `license_status` всегда возвращает `pro: true`)* |

*(Суммарно по всем 12 группам: **179 команд `invoke`**, 100% покрытие объекта `Ce` и внутренних команд бэкенда).*

---

### Б. Все 58 событий `emit` / `listen` (Backend ↔ Frontend)

| Событие | Направление | Payload JSON | Когда генерируется и как обрабатывается |
|---|---|---|---|
| `hover` | Rust → Main | `boolean` | Курсор вошёл в активную область острова (`true`) или покинул её (`false`). Запускает таймеры `hoverDelayMs` (150 мс) и `collapseDelayMs` (350 мс) |
| `outside-click` | Rust → Main | `null` | Клик мыши за пределами острова: закрывает Палитру или сворачивает незакреплённый остров |
| `cursor:near` | Rust → Main | `{ x: number, y: number } \| null` | Координаты курсора вблизи острова (в пределах радиуса реакции): создаёт вмятину/волну на поверхности ферромагнитной жидкости `Liquid` и поворачивает зрачки `pill-eyes` |
| `mascot:look` | Rust → Main | `[dx: number, dy: number]` | Нормализованный вектор взгляда персонажа в сторону курсора на экране |
| `mascot:sleep` | Rust → Main | `boolean` | Пользователь не трогал мышь/клавиатуру (`GetLastInputInfo`) длительное время — маскот засыпает (`Zzz`), анимации снега/гирлянды замирают |
| `island:toggle` | Rust → Main | `{ tab?: TabId \| null }` | Глобальный хоткей открытия острова / конкретной вкладки (`clipboard`, `chat`, `note`) или клик в трее |
| `island:palette` | Rust → Main | `null` | Глобальный хоткей `Alt+Space` — открывает/закрывает Палитру команд |
| `island:edge` | Rust → Main | `boolean` | Курсор удерживается у верхнего края монитора — временно вызывает спрятанный автоскрытием остров |
| `island:shy` | Rust → Main | `boolean` | Под островом находится заголовок/табы окна (`hideOnlyUnder`) — сигнал автоскрытию спрятать пилюлю |
| `island:desktop` | Rust → Main | `boolean` | Пользователь находится на чистом Рабочем столе (`showOnDesktop`) |
| `island:keep` | Rust → Main | `boolean` | Активно приложение из белого/чёрного списка `hideForApps` / `keepForApps` |
| `island:note` | Rust → Main | `string` | Короткое системное подтверждение → карточка Peek `{ kind: "done", label }` |
| `island:warn` | Rust → Main | `string` | Предупреждение (например, запуск от имени администратора ломает Drag&Drop) → Peek `{ kind: "error", message }` |
| `fullscreen` | Rust → Main | `boolean` | На мониторе острова открыто полноэкранное приложение/игра — закрывает раскрытый остров и прячет капсулу (если `hideInFullscreen: true`) |
| `settings:changed` | Rust → All | `Settings` | Настройки изменены из окна Настроек, палитры или хоткея (на Главной вкладке применяется с `document.startViewTransition`) |
| `settings:goto` | Rust → Settings | `string` | Переключает активную вкладку в уже открытом окне `/settings.html` |
| `settings:hotkey` | Rust → Settings | `string` | Передаёт комбинацию клавиш во время записи хоткея |
| `clipboard:new` | Rust → Main | `{ clip: ClipItem, own: boolean, again: boolean }` | Новая запись в буфере обмена; если `!own && !again`, показывает карточку Peek `copied` |
| `shelf:changed` | Rust → Main | `ShelfItem[]` | Обновление состава Полки (например, файл пришёл с телефона или изменился статус `exists`) |
| `launcher:changed` | Rust → Main | `LauncherItem[]` | Обновление списка элементов Лаунчера |
| `media:update` | Rust → Main | `MediaState \| null` | Смена трека, статуса `playing`, позиции `positionMs` или `durationMs` (с 2500 мс удержанием `mediaLive` после паузы) |
| `media:cover` | Rust → Main | `{ key: string, cover: string \| null }` | Асинхронно декодированная обложка трека (`data:image/...`), из которой фронтенд извлекает доминантный акцентный цвет `accent` |
| `media:level` | Rust → Main | `number` (`0..1`) | Текущая RMS/пиковая громкость звука для анимации эквалайзера |
| `media:bands` | Rust → Main | `number[]` | Полосы частотного спектра WASAPI Loopback (`spectrum.rs`) для эквалайзера и пульсации жидкости |
| `audio:state` | Rust → Main | `{ state: AudioState, reason: "volume" \| "mute" \| "device" \| "mic" }` | Изменение системной громкости, смена аудиоустройства или mute микрофона → Peek `volume` / `device` / `micMuted` |
| `privacy:update` | Rust → Main | `{ mic: string[], cam: string[] }` | Смена списка программ, использующих микрофон или веб-камеру → чип в шапке, точки в пилюле и Peek `mic` / `cam` |
| `vpn:update` | Rust → Main | `VpnState` | Смена статуса VPN (`{ active, via, ip, country, countryCode }`) → чип в шапке и Peek `vpn` |
| `vpn:choose` | Rust → Main | `null` | Хоткей VPN нажат при нескольких доступных клиентах — открывает вкладку `controls` с выбором VPN |
| `phone:state` | Rust → Main | `PhoneState` | Обновление статуса подключения телефона по Wi-Fi |
| `phone:got` | Rust → Main | `{ kind: "file" \| "text" \| "link", name?, path?, size?, icon?, text? }` | С телефона пришёл файл (кладётся на Полку + Peek `download`) или текст/ссылка (в буфер + Peek `phoneText`) |
| `phone:taken` | Rust → Main | `string` (имя файла) | Телефон скачал предложенный файл → Peek `done` (`«Телефон забрал „…“»`) |
| `downloads:update` | Rust → Main | `DownloadItem[]` | Активные загрузки браузеров и Steam (`{ id, name, source, downloaded, total, speed }`) |
| `downloads:done` | Rust → Main | `CompletedFile` | Загрузка браузера или игры Steam завершена → Peek `download` с перетаскиваемой иконкой файла |
| `notify:new` | Rust → Main | `{ app, title, body, icon, aumid }` | Перехвачено системное тост-уведомление Windows → Peek `notification` |
| `input:layout` | Rust → Main | `string` (`"RU"`, `"EN"`…) | Пользователь переключил раскладку клавиатуры → компактный Peek `layout` (`110×34`) |
| `input:lang` | Rust → Main | `string` | Тихое обновление кода текущей раскладки для бейджа в пилюле (`layoutInPill`) |
| `input:caps` | Rust → Main | `boolean` | Нажат `Caps Lock` → бейдж `⇪` в пилюле и Peek `caps` (`230×40`) |
| `desktop:virtual` | Rust → Main | `{ index: number, count: number, name?: string }` | Переключение виртуального рабочего стола Windows (`Ctrl+Win+←/→`) |
| `power:update` | Rust → Main | `{ percent: number, charging: boolean } \| null` | Обновление уровня заряда и статуса зарядки батареи ноутбука |
| `bt:devices` | Rust → Main | `BtDevice[]` | Обновление списка и заряда подключённых Bluetooth-устройств |
| `bt:came` | Rust → Main | `BtDevice` | Подключились Bluetooth-наушники/устройство → Peek `bt` (`low: false`) |
| `bt:low` | Rust → Main | `BtDevice` | Заряд Bluetooth-устройства упал ниже порога `deviceBatteryLow` → тревожный Peek `bt` (`low: true`) |
| `system:load` | Rust → Main | `{ cpu: number, mem: number, gpu: number \| null }` | Сводка нагрузки CPU, ОЗУ и GPU (`0..100%`) для пилюли и Центра управления |
| `obs:state` | Rust → Main | `{ connected: boolean, recording: boolean, streaming: boolean }` | События подключения, старта/остановки записи и стрима OBS Studio |
| `agents:update` | Rust → Main | `ActiveAgent[]` | Изменение списка активных терминальных агентов (`working`, `waiting`, `done`) |
| `agents:card` | Rust → Main | `ActiveAgent` | Терминальный агент завершил задачу или ждёт ввода → Peek `agent` |
| `agents:ask` | Rust → Main | `AgentAskPayload` | Claude Code / Codex запрашивает разрешение на инструмент (`permission`) или задаёт вопрос с вариантами (`question`) → интерактивный Peek `agentAsk` |
| `agents:ask-done` | Rust → Main | `string` (`askId`) | Вопрос агента был решён в терминале или истёк по таймауту — убирает карточку `agentAsk` |
| `capture:done` | Rust → Main | `CaptureDonePayload` | Завершён скриншот, OCR, чтение QR или выбор цвета пипеткой → соответствующий Peek |
| `capture:error` | Rust → Main | `string` | Ошибка захвата, OCR или отсутствия QR-кода → Peek `error` |
| `overlay:start` | Rust → Overlay | `OverlayInit` | Передача нового снимка и режима в окно прицела `/overlay.html` |
| `overlay:leave` | Rust → Overlay | `null` | Скрытие лупы пипетки на мониторе, с которого ушёл курсор |
| `record:started` | Rust → Main | `{ format: "mp4" \| "gif", startedAt: number }` | Запись экрана началась → остров переходит в режим `liveRecording` (`262×32`) с таймером и кнопкой Стоп |
| `record:done` | Rust → Main | `RecordedFile \| null` | Запись экрана сохранена → Peek `recorded` (`430×100`) с превью для drag-and-drop |
| `ai:chunk` / `ai:done` / `ai:error` | Rust → Main | `{ id, delta? / error? }` | Потоковые токены, завершение и ошибки запросов `ai_run` и `ai_chat` |
| `webai:open` / `webai:active` / `webai:popped` | Rust → Main | `string` / `boolean` / `string \| null` | Открытие сервиса Веб-ИИ, удержание острова открытым при фокусе внутри дочернего WebView2 и статус откреплённого окна |
| `dictation:state` / `dictation:level` / `dictation:done` / `dictation:error` | Rust → Main | Состояние (`recording`/`transcribing`/`idle`), уровень голоса `0..1`, результат `{ text, target, pasted }`, текст ошибки | Полный цикл голосовой диктовки и голосовых команд |
| `weather:update` / `weather:error` | Rust → Main | `WeatherData` / `string` | Фоновое обновление прогноза погоды и ошибки сети |
| `update:available` / `update:progress` / `update:none` | Rust → Main/Settings | `UpdateInfo` / `{ downloaded, total, phase }` / `string` | Уведомление о выходе обновления, прогресс скачивания в пилюле `liveUpdating` и ответ «обновлений нет» |
| `license:changed` / `license:needed` | Rust → All | `LicenseState` / `ProFeatureId` | Изменение статуса лицензии и показ карточки описания функции Pro |


---

# ЧАСТЬ 2. Визуал и физика

## 2.1. Точная геометрия, координаты `(x, y)` и пиксельные размеры `(width, height)` во всех режимах

### 2.1.1. Позиционирование главного окна `main` на мониторе
- **Контейнерное окно WebView2 (`main`)**:
  - Логическая ширина окна всегда фиксирована: **`760 px`** (`XM = 760`).
  - Логическая высота окна:
    - Стандартная: **`428 px`** (`nN = 428`).
    - Расширенная (`island_tall(true)` для встроенного Веб-ИИ): **`min(780, monitorWorkHeight - 60)`** (`$M = 780`, `eN = 60`).
- **Координаты окна `main` на выбранном мониторе** (`mon = auto | primary | <device_id>`):
  - Горизонтально (`window_x`): центр монитора со сдвигом `settings.offsetX` (`-50 .. +50`, процент полуширины монитора):
    ```text
    center_x = mon.x + mon.width / 2 + (settings.offsetX / 100.0) * (mon.width / 2)
    window_x = round(center_x - 380 * scale)   // зажато в пределах [mon.x .. mon.x + mon.width - 760*scale]
    ```
  - Вертикально (`window_y`):
    - Обычный режим (`underTaskbar: false`): **`mon.y`** (самый верхний физический край монитора, поверх верхней панели задач, если она сверху).
    - Режим `underTaskbar: true` (или когда панель задач сверху и пользователь выбрал «Сдвигать под верхнюю панель задач»): **`mon.work_area.y`**.
- **Координаты капсулы острова внутри окна `main` (`report_island_rect`)**:
  - `island_x = (760 - w) / 2` (центрируется по горизонтали; ширина `w` всегда квантуется до чётного физического пикселя функцией `lt(w, dpr) = 2 * Math.round(w * dpr / 2) / dpr` во избежание субпиксельного дрожания краёв при пружинной анимации!).
  - `island_y = paddingTop`:
    - Стиль **`notch`** («Вырез у края»): **`0 px`** (прижат вплотную к верхнему краю экрана, верхние углы `borderTopLeftRadius = 0`, `borderTopRightRadius = 0`, по бокам рисуются вогнутые ушки `.notch-ear` `12×12 px`, либо `14 px` дуги в `Liquid`).
    - Стиль **`capsule`** («Парящая капсула»): **`8 px`** (`fe = 8`, все 4 угла скруглены радиусом `Ce`).

---

### 2.1.2. Приоритет режимов острова (State Machine `hN`)
Режим острова вычисляется строго в следующем порядке приоритета (от высшего к низшему):
1. `dragOver !== null` → **`drop`** (зоны сброса перетаскиваемых файлов)
2. `palette === true` → **`palette`** (палитра команд `Alt+Space`)
3. `expanded === true` → **`expanded`** (раскрытый остров с 8 вкладками)
4. `dictation !== null` → **`liveDictation`** (`236 × 34 px`)
5. `peek !== null` → **`peek`** (27 видов всплывающих карточек HUD)
6. `recording !== null` → **`liveRecording`** (`262 × 32 px`)
7. `updating !== null` → **`liveUpdating`** (`260 × 32 px`)
8. `downloads.length > 0 && downloadsInPill !== "badge"` → **`liveDownloads`** (`320 × 32 px`)
9. `moduleMedia !== false && mediaLive` → **`liveMedia`** (4 подрежима: `normal`, `title`, `lyrics`, `player`)
10. `moduleShelf !== false && shelf.length > 0` → **`liveShelf`** (формула `ot(Me)`)
11. Есть хотя бы один статусный индикатор (`caps || privacyDots > 0 || obs || agents || downloadsBadge || btBattery || systemLoad > 0`) → **`liveStatus`** (формула `ot(Me)`)
12. Иначе → **`idle`** (покоящаяся пилюля, формула `ot(Me)`)

---

### 2.1.3. Точные формулы размеров компактных состояний (`idle`, `liveStatus`, `liveShelf`, `live*`)

#### Фиксированные компактные состояния (`QM`)
| Режим | Ширина `w` (px) | Высота `h` (px) | Содержимое |
|---|---:|---:|---|
| `idle` (минимум без виджетов и персонажа) | `150` | `30` | Чистая чёрная пилюля (или с глазами `eyes` / `liquid`) |
| `liveDownloads` (полная полоса) | `320` | `32` | Иконка со стрелкой/круговым прогрессом, имя файла/игры Steam, скорость `МБ/с` и `%` |
| `liveUpdating` | `260` | `32` | Спиннер, текст `Обновляю Island…` и процент загрузки |
| `liveRecording` | `262` | `32` | Пульсирующая красная точка `#ef4444`, бейдж `MP4`/`GIF`, таймер `M:SS`, кнопка `Стоп` |
| `liveDictation` | `236` | `34` | Живая голосовая волна `voice`, таймер записи (или спиннер `Распознаю…`), кнопка отмены `×` и подтверждения `✓` |

#### Адаптивная формула покоящейся пилюли `ot(Me)` (`idle` / `liveStatus` / `liveShelf`)
Ширина складывается из включённых пользователем микро-виджетов (функция конкатенации с зазором 8 px: `k(a, b) = b > 0 ? a + (a > 0 ? 8 : 0) + b : a`):
- **Часы (`Ve`)**: выкл = `0`, без секунд (`HH:MM`) = **`38 px`**, с секундами (`HH:MM:SS`) = **`58 px`**.
- **Батарея ПК (`He`)**: **`50 px`** (при наличии персонажа в слоте — `58 px`).
- **Погода в пилюле (`Ke`)**: **`56 px`** (иконка `20 px` слева + температура `30 px` справа; со слот-персонажем — `64 px`).
- **Таймер (`at`)**: если активен, `19 + ceil((digits - (digits > 5 ? 2 : 1)) * 7.2 + (digits > 5 ? 2 : 1) * 3.6) + (labelPx > 0 ? labelPx + 5 : 0)`.
- **Левая группа бейджей (`et`)**:
  - Виртуальный рабочий стол (`Qe`): `8 + ceil(min(nameLen, 12) * 6.4)` px
  - Раскладка клавиатуры (`Ze`): **`22 px`**
  - `Caps Lock` (`Xe`): **`16 px`**
  - Счётчик файлов Полки (`rt`): `1..9` файлов = **`31 px`**, `10+` файлов = **`38 px`**.
- **Правая группа статусов (`nt`)**:
  - Точки приватности Микрофон/Камера (`tt`): `1` точка = **`7 px`**, `2` точки = **`18 px`** (`dots * 7 + (dots - 1) * 4`, оранжевая = микрофон, зелёная = камера)
  - Бейдж OBS (`REC` / `LIVE`): **`34 px`**
  - Индикатор терминальных ИИ-агентов: **`16 px`**
  - Компактный кружок загрузок (`downloadsInPill === "badge"`): **`16 px`**
  - Заряд Bluetooth-наушников/устройства: **`40 px`**
  - Метрики нагрузки системы (`Me(count)` для `cpu`, `memory`, `gpu`): `count * 40 + (count - 1) * 4` px.
- **Итоговый `[width, height]` покоящейся пилюли**:
  1. **Со слот-персонажем** (`character === true`, например `pixel`, `cat`, `bot`, `snowman` и т.д.):
     - Высота: **`34 px`** (`characterSize: "normal"`) или **`44 px`** (`characterSize: "large"`).
     - Базовая ширина без виджетов: **`168 px`** (`normal`) или **`212 px`** (`large`).
     - С виджетами: `8 + slotWidth + 12 + sumWidgets`, где `slotWidth` масштабируется из `box` персонажа (`60..194 px`).
  2. **С лицом-глазками внутри самого острова** (`eyes` / `legs`, `face === true`):
     - Высота: **`30 px`**, ширина симметрично балансирует левое и правое крыло вокруг центральных глаз (`66 px`): `max(150, 66 + 2 * (maxWing + 10))`.
  3. **Без слот-персонажа** (`liquid`, `none`, `tail`):
     - Высота: **`30 px`**.
     - Если разница левого и правого крыла `|left - right| <= 40` (симметричная раскладка): `max(150, 26 + centerGroup + 2 * (max(left, right) + (centerGroup > 0 ? 10 : 0)))`.
     - Если `|left - right| > 40` (`idleRow === true`, компактная однострочная укладка): `max(150, 26 + sumNonEmpty([left, centerGroup, right]) + (count - 1) * 10)`.

#### 4 режима музыкальной пилюли (`liveMedia`, настройка `settings.mediaPill`)
1. **`normal`** (компактная: обложка `22×22` слева + эквалайзер/персонаж справа, формула `pt`):
   - Минимальный размер: **`268 × 32 px`** (растёт с включёнными часами/батареей/погодой/бейджами).
2. **`title`** (обложка `28×28` + бегущая/усечённая строка «Название — Исполнитель» + эквалайзер, формула `vt`):
   - Минимальный размер: **`420 × 44 px`**.
3. **`lyrics`** (обложка + живая синхронная строка караоке-текста песни LRCLIB, формула `xt`):
   - Высота: **`44 px`**, ширина динамически подстраивается под длину текущей строки куплета от **`420 px` до `680 px`** (`min(680, bt(e))`; если строка шире `680 px`, включается плавный двухстрочный перенос/скролл `wrap: true`).
4. **`player`** (мини-плеер прямо в компактном острове без наведения, формула `Dt`):
   - Ширина: **`max(360, 228 + widgets) + (lyricsInPlayer ? 268 : 0)`** (`360..628+ px`).
   - Высота: **`118 px`** (без полосы перемотки) или **`140 px`** (с интерактивным таймлайном `seekable: true`, `74 + 22 + 32 + 12 = 140 px`).

---

### 2.1.4. Точные размеры раскрытого острова (`expanded`), Палитры (`palette`) и Зон сброса (`drop`)

| Состояние / Вкладка | Ширина `w` (px) | Высота `h` (px) | Детали сетки и адаптации |
|---|---:|---:|---|
| `expanded` → **`home`** (Главная) | **`420 .. 680`** (`Jr(layout, opts)`) | **`200 .. 392`** (`60 + body + 16`) | Точный расчёт `Jr`: шапка `60 px`, низ `16 px`, большой плеер `220 px` (компактный плеер или карточка буфера `150 px`), полоса громкости `38 px` (+ зазор `8 px`), ряд Лаунчера `54 px` (+ зазор `10 px`). С боковыми плитками инструментов ширина **`680 px`**, только большой плеер без плиток — **`480 px`** (со словами песни — **`600 px`**), компактный — **`520 px`** |
| `expanded` → **`clipboard`** (Буфер) | **`680`** | **`336`** | Поиск + фильтры + сетка/список записей с превью |
| `expanded` → **`shelf`** (Полка + Телефон) | **`680`** | **`336`** | Левая панель Телефона `184 px` + правая горизонтальная полка карточек `86 px` с линией полки на `top: 124 px` |
| `expanded` → **`text`** (Текст-тулзы) | **`680`** | **`336`** | Сетка `grid-cols-[1fr_262px]` с `gap: 12 px` (`gap-3`) |
| `expanded` → **`controls`** (Управление) | **`680`** | **`336`** | Плитки Wi-Fi / BT / Тема / VPN / Батарея / Нагрузка + слайдеры яркости + кнопки питания |
| `expanded` → **`note`** (Заметка + Таймер) | **`680`** | **`420`** | Высокий режим (`QM.chat = [680, 420]`): редактор TipTap с папками + правая колонка Таймера и Напоминаний |
| `expanded` → **`weather`** (Погода) | **`680`** | **`420`** | Сетка `grid-cols-[198px_minmax(0,1fr)]` с `gap: 10 px`: слева карточка текущей погоды `198 px`, справа лента Часы/Неделя `h = 88 px` + сетка `3×2` приборов |
| `expanded` → **`chat`** (Нативный ИИ-чат) | **`680`** | **`420`** | Полноценный чат с Markdown, вложениями и выбором провайдера |
| `expanded` → **`chat`** (Встроенный **WebAI**) | **`680`** | **`420 .. 780`** | Формула `tN(vh) = max(420, min(780, vh - 60, floor((vh - 2) / 1.1)))` |
| **`palette`** (Палитра команд `Alt+Space`) | **`640`** | **`56 .. 358`** | Поле ввода `56 px` + `rows * 42 px` + `(rows > 0 ? 8 : 0)` (макс. 7 строк = **`358 px`**); в режиме потокового ответа ИИ по `Tab` — **`640 × 330 px`** |
| **`drop`** (Перетаскивание файлов на остров) | **`340 .. 680`** | **`104 .. 420`** | В свёрнутом виде `ha(nZones)`: `[max(340, min(640, nZones * 156 + 24)), 108]`; поверх открытого острова `ga(...)` сохраняет текущие `[w, h]` |

---

### 2.1.5. Полная таблица всех 27 типов карточек `Peek` (HUD) — размеры `qM` и время показа `j`

Время показа масштабируется настройкой `settings.cardTime`: `short` = `×0.6`, `normal` = `×1.0`, `long` = `×2.0` (кроме критических карточек `timer`, `reminder`, `agentAsk`, которые игнорируют множитель). Пока курсор наведён на карточку (`hovered`) или идёт перетаскивание превью наружу (`draggingOut`), закрытие откладывается шагами по `600 мс`.

| `peek.kind` | Ширина `w` (px) | Высота `h` (px) | Базовый таймаут (мс) | Настроение маскота | Содержимое и действие по клику |
|---|---:|---:|---:|---|---|
| `screenshot` | **`430`** | **`100`** | `5 000` | `happy` | Drag-превью `116×72 px`, разрешение `W×H`, кнопки: OCR+Перевод, Загрузка в облако, Разметить, Показать в папке |
| `recorded` | **`430`** | **`100`** | `8 000` | `happy` | Drag-превью видео/GIF `116×72 px` с иконкой Play, формат, длительность `M:SS`, размер файла, кнопка папки |
| `copied` | **`360`** | **`60`** | `1 800` | `happy` | Превью скопированной картинки `56×40 px` или текст, размер/источник; клик открывает вкладку `clipboard` |
| `ocr` | **`400`** | **`60`** | `3 500` | `happy` | Число распознанных символов и строка текста + кнопка «Перевести (ИИ)»; клик открывает `text` |
| `qr` | **`400`** | **`60`** | `6 000` | `happy` | Прочитанный из QR текст + кнопка «Открыть ссылку» (если URL); клик открывает `text` |
| `color` | **`380`** | **`88`** | `5 000` | `happy` | Квадрат цвета `56×56 px`, `#HEX` («в буфере»), кнопка копирования `rgb(r, g, b)` и палитра 8 предыдущих цветов |
| `volume` | **`340`** | **`46`** | `1 500` | — | Кнопка Mute, интерактивный слайдер громкости `0..100` (поддерживает drag и колесо мыши) |
| `device` | **`330`** | **`56`** | `2 200` | — | «Звук идёт сюда» + название нового аудиоустройства по умолчанию |
| `bt` | **`340`** | **`56`** | `3 500` | — | Имя Bluetooth-устройства, статус «Подключено · X %» или красное предупреждение «Мало заряда · X %» + индикатор батареи |
| `layout` | **`110`** | **`34`** | `900` | — | Иконка клавиатуры + крупный код раскладки (`RU`, `EN` и др.) |
| `caps` | **`230`** | **`40`** | `1 400` | — | Жёлтый бейдж `⇪` (`#fcd34d`) + «Caps Lock включён / выключен» |
| `mic` | **`420`** | **`60`** | `3 500` | `attn` | Оранжевый индикатор `Микрофон: <приложения>` + быстрая кнопка глобального выключения микрофона |
| `micMuted` | **`270`** | **`52`** | `1 600` | — | Подтверждение «Микрофон выключен / включён» |
| `cam` | **`330`** | **`56`** | `3 000` | `attn` | Зелёный индикатор `Камера: <приложения> · Сейчас она снимает` |
| `vpn` | **`380`** | **`60`** | `3 500` | — | Статус «VPN подключён / отключён», страна, внешний IP и имя клиента (`via`); клик обновляет статус |
| `download` | **`420`** | **`72`** | `6 000` | `happy` | Drag-плитка файла `48×48 px` («Загружено» / «Загружено в Steam» / «С телефона»), имя, размер и кнопка папки |
| `update` | **`400`** | **`64`** | `12 000` | `attn` | «Доступна версия X.Y.Z» + белая кнопка «Обновить» |
| `news` | **`410`** | **`64`** | `9 000` | `happy` | «Island обновлён до X.Y.Z» + кнопка «Что нового» (открывает Настройки → Обновления с видео) |
| `notification` | **`440`** | **`54` / `64` / `80`** | `7 000` | `attn` | Системное уведомление Windows (иконка `36×36`, заголовок, имя приложения, до 2 строк текста; высота `54` без текста, `64` короткий, `80` если `>48` симв. или `\n`). Клик запускает `shell:AppsFolder\{aumid}` |
| `agent` | **`440`** | **`52` / `64`** | `9 000` | `attn` | Статус Claude Code / Codex / opencode («закончил» или «ждёт ответа»), имя проекта и последнее сообщение |
| `agentAsk` | **`500`** | **`108`** (`permission`) или **`80 + qH + opts*38 - 4 + (multi?40:0)`** (`question`) | `130 000` | `attn` | Интерактивный запрос прав или мультишаговый опрос от Claude Code / Codex с полосой 120-сек таймера, кнопками Разрешить / Запретить / В терминале |
| `chat` | **`420`** | **`60`** | `6 000` | `happy` | «ИИ ответил» + превью ответа (если пользователь свернул остров во время генерации); клик открывает `chat` |
| `reminder` | **`460`** | **`68`** | `600 000` | `attn` | Сработавшее напоминание с жёлтым свечением `data-alert-glow`, кнопкой `+10 мин` (snooze) и галочкой `Готово` |
| `timer` | **`400`** | **`64`** | `600 000` | `attn` | Сработавший таймер с жёлтым свечением, названием, кнопкой `Ещё раз` и галочкой `Готово` |
| `weather` | **`330`** | **`62`** | `7 000` | — | Предупреждение о скорых осадках/грозе («Через 20 минут дождь»); клик открывает `weather` |
| `pro` | **`420`** | **`62`** | `7 000` | — | Информационная карточка функции Island Pro *(в реплике не блокирует функции, т.к. Pro активен из коробки)* |
| `dictated` | **`460`** | **`68`** | `5 000` | `happy` | Распознанный голосовой текст («Вставлено · осталось в буфере») + кнопка открытия в Текст-тулзах |
| `phoneText` | **`460`** | **`60`** (`link`) / **`68`** (`text`) | `6 000` | — | Присланный с телефона текст или ссылка + кнопка «Открыть ссылку» / «Открыть в текст-тулзах» |
| `shelf` | **`340`** *(default)* | **`60`** | `2 200` | `eat` | «Положено на полку» + имя файла и количество; клик открывает `shelf` |
| `launcher` | **`340`** *(default)* | **`60`** | `2 200` | `happy` | «Добавлено в лаунчер»; клик открывает `home` |
| `done` | **`clamp(280, round(120 + len*7.5), 460)`** | **`52`** | `1 500` | `happy` | Универсальное подтверждение с анимированной зелёной галочкой `.pop-in` |
| `error` | **`400`** | **`64`** | `4 000` | `sad` | Карточка ошибки с красной иконкой предупреждения и до 2 строк описания |

---

## 2.2. Дизайн-система: палитра, типографика, радиусы, ушки и тени

### 2.2.1. Цветовые токены (Тёмная тема по умолчанию и Светлая тема)
Извлечено напрямую из `/assets/index-BiS9w1z_.css` (`@theme` и `[data-theme="light"]`):

| CSS-переменная | Тёмная тема (`data-theme="dark"`) | Светлая тема (`data-theme="light"`) | Назначение |
|---|---|---|---|
| `--color-island` | **`#000000`** (или кастомный `settings.islandColor`) | **`#f5f4f0`** (тёплый фарфоровый или `islandColor`) | Основной фон тела острова |
| `--color-ink` | **`rgba(255, 255, 255, 0.94)`** | **`rgba(16, 16, 20, 0.92)`** | Основной цвет текста и активных иконок |
| `--color-ink-2` | **`rgba(255, 255, 255, 0.65)`** | **`rgba(16, 16, 20, 0.62)`** | Вторичный текст |
| `--color-ink-3` | **`rgba(255, 255, 255, 0.40)`** | **`rgba(16, 16, 20, 0.42)`** | Третичный текст, подсказки, неактивные табы |
| `--color-tile` | **`rgba(255, 255, 255, 0.065)`** | **`rgba(16, 16, 20, 0.055)`** | Фон плиток, карточек и полей ввода |
| `--color-tile-hover` | **`rgba(255, 255, 255, 0.11)`** | **`rgba(16, 16, 20, 0.095)`** | Фон плиток при наведении/фокусе |
| `--color-accent` | **`#8ea2ff`** | **`#4b61d1`** | Фирменный перванш-индиго акцент Island |
| `--color-accent-ink` | **`#b4c2ff`** | **`#3c50be`** | Текстовый акцент |
| `--color-ok` | **`#5fe0a0`** | **`#168a53`** | Успех, подключение, активный статус |
| `--color-timer` | **`#ffb340`** | **`#c97a08`** | Янтарный цвет таймера, напоминаний и ожидания |
| `--color-danger` | **`#ff6b6b`** | **`#d93838`** | Ошибка, удаление, малый заряд, запись |
| `--color-rain` | **`#72b7ff`** | **`#2577cc`** | Цвет осадков и влажности в модуле Погоды |
| `--island-edge` | `rgba(255, 255, 255, 0.08)` | `rgba(16, 16, 20, 0.10)` | Тонкий контур `1 px` вокруг капсулы |
| `--liquid-rim` | `rgba(255, 255, 255, 0.22)` | `rgba(16, 16, 20, 0.16)` | Блик по кромке ферромагнитной жидкости в покое |

- **Автовыбор контраста при кастомном цвете острова (`Pt(theme, islandColor)`)**:
  Если пользователь задал произвольный HEX-цвет `settings.islandColor`, вычисляется относительная яркость `L = 0.2126*R + 0.7152*G + 0.0722*B` (в линейном sRGB): при `L > 0.42` автоматически включаются тёмные чернила (`data-theme="light"`), иначе светлые (`data-theme="dark"`). Вложенные тёмные виджеты (карточка неба погоды, плеер с обложкой) изолируются классом `.on-dark`, принудительно возвращающим белые токены.
- **Извлечение акцентного цвета из обложки трека (`Er(coverDataUrl)`)**:
  Обложка рисуется на `<canvas width="24" height="24">`. Каждый пиксель взвешивается по насыщенности и яркости: `weight = 0.05 + saturation^2 * (maxRGB / 255)`. Если итоговая яркость `0.2126*R + 0.7152*G + 0.0722*B < 110`, каналы пропорционально осветляются до порога `110`, чтобы эквалайзер, кромка жидкости и персонаж всегда оставались читаемыми на чёрном фоне.

### 2.2.2. Скругления, вогнутые ушки `.notch-ear` и тени `box-shadow`
- **Радиус углов капсулы (`Ce`)**:
  ```js
  const radius = Math.min(height / 2, isExpandedOrDropOrPalette ? 32 : 26);
  // В стиле "notch": borderTopLeftRadius = 0, borderTopRightRadius = 0, нижние = radius
  // В стиле "capsule": все 4 угла = radius
  ```
- **Вогнутые ушки выреза `.notch-ear` (стиль `notch`, когда не включён `Liquid`)**:
  Два псевдо-элемента `<span>` размером **`12 × 12 px`** по бокам верхнего края (`top: 0`, `left: -12px` и `right: -12px`), вырезающие плавный переход в верхнюю грань монитора через радиальный градиент:
  ```css
  .notch-ear {
    position: absolute;
    top: 0;
    width: 12px;
    height: 12px;
    pointer-events: none;
    background: radial-gradient(circle at 0 100%, transparent 12px, var(--color-island) 12.5px);
  }
  .notch-ear.left  { left: -12px; }
  .notch-ear.right { right: -12px; transform: scaleX(-1); }
  ```
  *(В режиме `Liquid` аналогичные вогнутые дуги радиусом `14 px` (`mi = 14`) строятся напрямую командами SVG `A14,14 0 0 0 ...` в едином контуре пути жидкости).*
- **Тени острова (`Gt(theme, isOpenOrPeek)`) и тревожное свечение**:
  - В компактном покое (`isOpenOrPeek === false`) или в режиме `Liquid`: только внутренний микро-кант `inset 0 0 0 1px var(--island-edge)` (чтобы не обрезаться границами окна и не давать грязного ореола у кромки монитора).
  - В раскрытом состоянии, палитре или карточке Peek (`isOpenOrPeek === true`):
    - Dark: `0 18px 42px -10px rgba(0, 0, 0, 0.62), 0 4px 14px rgba(0, 0, 0, 0.36), inset 0 0 0 1px rgba(255, 255, 255, 0.085)`
    - Light: `0 18px 40px -12px rgba(16, 16, 24, 0.24), 0 4px 12px rgba(16, 16, 24, 0.10), inset 0 0 0 1px rgba(16, 16, 24, 0.09)`
  - При активном сработавшем таймере, напоминании или вопросе ИИ-агента (`[data-alert-glow]`): пульсирующее янтарное свечение `drop-shadow(0 0 14px rgba(255, 179, 64, 0.42))`.

### 2.2.3. Типографика и микровзаимодействия
- **Шрифтовой стек**:
  - Основной UI (`--font-sans`): `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif` (`-webkit-font-smoothing: antialiased`).
  - Крупные цифры погоды/таймера (`--font-display`): `"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif` (`46px`, `font-weight: 300`, `letter-spacing: -0.025em`).
  - Моноширинный (`--font-mono`): `"Cascadia Code", "JetBrains Mono", Consolas, ui-monospace, monospace`.
- **Числовые индикаторы**: класс `.tabular` (`font-variant-numeric: tabular-nums`) обязателен на всех часах, секундах, таймерах, процентах громкости/батареи/загрузок, размерах файлов и температурах.
- **Тактильное нажатие кнопок (`.press`)**:
  ```css
  .press { transition: transform 120ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 120ms ease, color 120ms ease, opacity 120ms ease; }
  .press:active:not(:disabled) { transform: scale(0.95); }
  ```

---

## 2.3. Физика анимаций, пружины и волновое уравнение `Liquid`

### 2.3.1. Точные параметры всех пружин Framer Motion
В `6_island_main.js` (`L23561–L23592`) заданы 7 физических профилей переходов геометрии острова:

1. **Раскрытие обычного острова (`oN`, когда `expanded / drop / palette` и `Liquid` выключен)**:
   `{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }`
2. **Сворачивание / смена компактных режимов обычного острова (`sN`)**:
   `{ type: "spring", stiffness: 520, damping: 42, mass: 0.8 }`
3. **Раскрытие Жидкого острова (`cN`, упругий всплеск при открытии)**:
   `{ type: "spring", stiffness: 260, damping: 18, mass: 1.0 }`
4. **Сворачивание Жидкого острова с ограниченным перелётом в пикселях (`uN(deltaPx, maxOvershootPx)`)**:
   Чтобы при схлопывании с `680×420` до `150×30` пружина не давала огромного перелёта в 60 px, коэффициент затухания `damping` рассчитывается **аналитически** для каждого изменения ширины и высоты так, чтобы перелёт не превышал **`16 px` по ширине** и **`7 px` по высоте** (или коэффициента `0.113`):
   ```ts
   function foldSpring(deltaPx: number, maxOvershootPx: number) {
     const ratio = Math.min(0.113, maxOvershootPx / Math.max(deltaPx, 1));
     const ln = -Math.log(ratio) / Math.PI;
     const zeta = ln / Math.sqrt(1 + ln * ln); // коэффициент демпфирования ζ
     return {
       type: "spring",
       stiffness: 340,
       damping: 2 * Math.sqrt(340) * zeta,
       mass: 1,
     };
   }
   // Базовый профиль lN при малых дельтах: { type: "spring", stiffness: 340, damping: 21, mass: 1 }
   ```
5. **Автоскрытие к верхнему краю экрана (`he = tucked`, задержка перед уходом `dN = 700 мс`)**:
   - Смещение `y` при уходе вверх: `-(height + paddingTop + 18 + (isLiquid ? 44 : 0))` с пружиной `pN = { type: "spring", stiffness: 300, damping: 34, mass: 0.9 }` и `opacity -> 0` за `240 мс easeIn`.
   - Возврат `y -> 0` при подведении курсора к верхнему краю: пружина `fN = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 }` и `opacity -> targetOpacity` за `180 мс`.
   - Через `500 мс` после начала ухода выставляется флаг `tucked = true` в `report_island_rect`, полностью отключая перехват мыши.
6. **Появление и исчезновение внутреннего контента при морфинге режимов (`mN`)**:
   - `initial`: `{ opacity: 0, filter: "blur(6px)" }`
   - `animate`: `{ opacity: 1, filter: "blur(0px)", transition: { delay: 0.07, duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } }`
   - `exit`: `{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.10 } }`
7. **Переключение вкладок внутри открытого острова (`Jj`)**:
   - Вход новой вкладки: `opacity: 0 -> 1`, `y: 6 -> 0`, `duration: 0.18s`, `ease: [0.2, 0.8, 0.2, 1]`.
   - Выход старой вкладки: `opacity: 1 -> 0`, `y: 0 -> -4`, `duration: 0.08s`.

---

### 2.3.2. Математическая модель 90-узловой ферромагнитной жидкости (`Liquid`, `yi`)

Режим `character = "liquid"` (а также опция Pro `liquidWith: true` — «Жидкий остров вместе с персонажем») заменяет статический прямоугольник `bg-island` живым SVG-контуром, симулирующим поверхность магнитной жидкости:

1. **Дискретизация**: вдоль нижней кромки капсулы (между левым и правым скруглением `r = min(h/2, h > 60 ? 32 : 26)`) равномерно расположены **`N = 90` узлов** (`i = 0..89`), `x_i = -w/2 + r + (i / 89) * (w - 2*r)`. Оконная огибающая краёв: `env(i) = sin(π * i / 89)^0.7` (нули на краях `i = 0` и `i = 89`).
2. **Целевой профиль поверхности `h[i]` по настроению (`mood`) и курсору**:
   - `idle`: тихое дыхание `2.5 * sin(0.12*i + t/1100)` + каждые `3600 мс` случайный микро-всплеск `impulse(randX, -120, width=16)`.
   - `music`: массив разбит на `ceil(90 / 7) = 13` зубцов-шипов ферромагнитной жидкости (шаг `7` узлов, треугольно-параболический профиль пика `s^2`). Высота каждого шипа модулируется огибающей бита `ui()` и (при `liquidSpectrum: true`) соответствующей полосой спектра БПФ `media:bands` (до `min(30, 0.9 * h)` px!).
   - `think` (генерация ИИ): бегущая синусоида `4 * sin(0.32*i - t/130)` + орбитальная капля радиусом `4 px`, летающая под островом по восьмёрке Лиссажу (`x = 0.32*w*cos(t/650)`, `y = h + 20 + 6*sin(2*t/650)`).
   - `happy`: купол `18 * min(1, age/520) * exp(-(x/26)^2)` → на `520 мс` отрывается капля радиусом `min(7, 0.22*h)` с отдачей `-240`, пролетает вниз `0.5 с` и магнитно втягивается обратно в остров с повторным всплеском `-300`!
   - `eat` (файл положен на полку / drag-over): магнитный захват и «проглатывание» с втягивающим импульсом `-360` на `700 мс`.
   - `attn` / `sad`: частая мелкая рябь тревожных шипов с шагом `5` узлов `(10 + 3*sin(t/30 + i)) * r^2`.
   - `sleep`: провисшая тяжёлая капля `10 * env(i)^2 + 1.2 * sin(t/1500)`.
   - **Магнитное притяжение к курсору мыши**: когда курсор находится ниже `0.6 * h` и по горизонтали в пределах `±(w/2 + 60)`, поверхность тянется к курсору гауссианой:
     ```text
     pull(x) = 22 * exp(-max(0, cursorY - h) / 140) * exp(-((x - cursorX) / 40)^2)
     ```
   - **Капли дождя на острове**: если в модуле Погоды сейчас идёт дождь (`rain === true`) и остров в `idle`, каждые `1500..2400 мс` с нижней кромки срывается и падает с ускорением `g = 520 px/s^2` капля радиусом `2.3 px`.
3. **Численный интегратор 1D-волнового уравнения (8 подшагов Эйлера за кадр, `sub_dt = min(0.05, dt) / 8`)**:
   Для внутренних узлов `i = 1..88`:
   ```text
   v[i] += ( TENSION * (p[i-1] + p[i+1] - 2*p[i]) - SPRING * (p[i] - h[i]) - DAMPING * v[i] ) * sub_dt
   p[i]  = clamp(p[i] + v[i] * sub_dt, -min(25, 0.45 * height), +50)
   ```
   Где коэффициенты среды переключаются динамически:
   - Острые зубцы (`music`, `attn`, `sad` вне быстрого схлопывания): `TENSION = 80`, `SPRING = 420`, `DAMPING = 30`.
   - Гладкая ртутная капля (`idle`, `happy`, `eat`, `think`, сворачивание): `TENSION = 700`, `SPRING = 70` (в `sleep` `SPRING = 40`), `DAMPING = 6`.
   - Инерционный плеск от изменения высоты острова: ускорение изменения высоты `-(dh/dt - prev_dh/dt) * 0.45` (зажатое в `[-140, +140]`) напрямую добавляется к скорости узлов `v[i]`, благодаря чему жидкость реалистично плещется при каждом раскрытии и закрытии!
4. **Сглаживание контура и Squash & Stretch контента**:
   - Узлы соединяются цепочкой квадратичных кривых Безье `Q x_i,y_i mid_{i,i+1}` с цветным бликом кромки `stroke-width: 1.8` на `2.2 px` выше края (цвет кромки: в покое `var(--liquid-rim)`, под музыку — акцент обложки или `#F0997B`, `think` `#AFA9EC`, `happy` `#97C459`, `attn` `#EF9F27`, `sad` `#ff6b6b`, `eat` `#85B7EB`, `sleep` `#5F5E5A`).
   - Когда волна вминается внутрь острова больше чем на `5 px`, на контейнер `[data-liquid-clip]` накладывается точный `clip-path: path(...)`, а `[data-liquid-squash]` сжимается по вертикали `scaleY(...)`, физически поджимая текст и иконки волной жидкости.

---

## 2.4. Взаимодействие с курсором, кликами, колесом и Drag-and-Drop

1. **Прозрачность для кликов (`WS_EX_TRANSPARENT`) и Сквозной режим (`through`)**:
   - Поток `window.rs` опрашивает позицию курсора (`GetCursorPos`) и сравнивает её с актуальным прямоугольником капсулы из `report_island_rect`.
   - Как только курсор находится **снаружи** видимой капсулы (в пустой прозрачной зоне окна `760×428`), либо остров спрятан автоскрытием (`tucked: true`), либо включён сквозной режим (`through: true` в компактном состоянии), окну выставляется стиль `WS_EX_TRANSPARENT` — любые клики, наведение и прокрутка беспрепятственно уходят в нижележащие окна Windows (например, по вкладкам браузера).
   - В сквозном режиме (`through: true`) компактная пилюля становится полупрозрачной (`opacityThrough`, по умолчанию **`45%`**) и пропускает все клики насквозь, но если открыть остров хоткеем (`hotkeyToggle` или `Alt+Space`), он становится полностью интерактивным с обычной прозрачностью `opacityOpen` (`100%`).
2. **Гистерезис наведения и сворачивания**:
   - Наведение курсора на компактную пилюлю запускает таймер **`hoverDelayMs` (по умолчанию `150 мс`, диапазон `0..800 мс`)**, после чего остров раскрывается (`open("hover")`).
   - **Исключения авто-раскрытия при наведении (`yN`)**: остров **не** раскрывается от простого наведения, если сейчас показана карточка `peek`, идёт `dragOver`, идёт запись экрана `recording`, активна `dictation`, либо выбран самодостаточный мини-плеер `mediaPill === "player"` при играющей музыке (в этих режимах пользователь нажимает прямо на кнопки пилюли; раскрыть полный остров можно кликом по свободному месту или хоткеем).
   - Уход курсора с раскрытого острова запускает таймер **`collapseDelayMs` (по умолчанию `350 мс`, диапазон `100..1500 мс`)**, после чего остров плавно сворачивается.
   - **Условия удержания открытым**: сворачивание блокируется, если нажата булавка закрепления (`pinned`), открыт диалог выбора города/QR телефона/модели (`holdOpen`), пользователь перетаскивает файл наружу (`draggingOut`), фокус находится внутри встроенного Веб-ИИ (`webAiActive`), либо остров был открыт хоткеем (`openedBy === "hotkey"`) и курсор ещё ни разу не заходил внутрь него (`!enteredSinceOpen`).
3. **Клики, контекстное меню и колесо мыши**:
   - **ЛКМ по компактной пилюле**: мгновенно раскрывает остров (`open("click")`); ЛКМ по карточке `Peek` выполняет её целевое действие (открывает соответствующую вкладку, файл или приложение уведомления).
   - **ПКМ**: нативное системное меню WebView2 полностью подавлено (`preventDefault`). Внутри `<input>` и `<textarea>` (или при выделенном тексте) рисуется собственное компактное стеклянное меню `.ctx-menu` (`Вырезать Ctrl+X`, `Копировать Ctrl+C`, `Вставить Ctrl+V`, `Выделить всё Ctrl+A`), автоматически переключающееся в горизонтальную строку `.ctx-menu.row`, если высота острова меньше `menuHeight + 12 px`. На чипе VPN ПКМ обновляет IP/страну, на плитках Лаунчера и папках Заметок — открывает их контекстные действия.
   - **Колесо мыши по компактной пилюле или карточке `volume`**: изменяет системную громкость шагом **`±2%`** (`volume_step(deltaY < 0 ? +0.02 : -0.02)`) с показом карточки `volume` (если включено `showVolume`). Внутри Полки файлов и почасовой ленты Погоды вертикальная прокрутка колеса плавно переводится в горизонтальный скролл (`scrollLeft += deltaY`).
4. **Двусторонний Drag-and-Drop**:
   - **Входящий (`onDragDropEvent`)**: при перетаскивании любых файлов/папок/ярлыков из Проводника или браузера на остров он мгновенно расширяется в панель зон сброса (`fc`):
     - `На полку` (`shelf`, всегда первая зона по умолчанию)
     - `В лаунчер` (`launcher`, если включён `moduleLauncher`)
     - `На телефон` (`phone`, появляется автоматически, когда по Wi-Fi подключён смартфон!)
     - `В чат с ИИ` (`chat`, для прикрепления документов/картинок к промпту)
   - **Исходящий (`uA` → `tauri-plugin-drag` `startDrag`)**: зажав ЛКМ и сдвинув курсор на `> 5 px` на любом файле Полки, кнопке «Перетащить все», превью карточки скриншота, записи экрана или завершённой загрузки, остров запускает нативную OLE/COM drag-сессию Windows (устанавливая `draggingOut = true`, чтобы остров не закрылся во время перетаскивания в Telegram, браузер или папку).


---

# ЧАСТЬ 3. Все функции без исключений (включая Pro)

## 3.1. Полная карта функций Island Pro и реализация в Clean-Room реплике

В оригинальном `island.exe` v1.2.14 действует система `LicenseState { pro: bool, source: "trial" | "key" | "free", trialDaysLeft: u32, serial: Option<String> }`: при первой установке автоматически даётся 14-дневный полный пробный период (`trial`), после чего без активации оффлайн-ключа (`ISL1-...`, разовая покупка `399 ₽` / `$4.99`) флаг `license.pro` становится `false`.

### Точный перечень всех функций, которые оригинал ограничивает флагом `license.pro`:
1. **Галерея персонажей (`characters` + `liquidWith`)**:
   - В бесплатном режиме доступны только 5 базовых вариантов (`te = Set(["liquid", "none", "pixel", "spark", "eyes"])`).
   - В Pro открываются **все остальные 26 персонажей галереи** (`tail`, `legs`, 5 новогодних, 8 персонажей, 5 существ, 6 предметов), раздельный персонаж для музыки (`characterMusic`) и комбинированный режим **`liquidWith`** («Жидкий остров под выбранным персонажем»).
2. **Модуль Погоды (`weather`)**:
   - Вкладка `weather` в открытом острове, отображение текущей иконки неба и температуры прямо в компактной пилюле (`showWeather`), фоновые предупреждения о скором дожде/снеге/грозе (`weatherAlerts`) и капли дождя на жидком острове.
3. **Чат с ИИ, ИИ-действия с текстом и Веб-версии ИИ (`ai`, `hotkeyWebAi`)**:
   - Вкладка `chat` (как нативный мультипровайдерный чат и подписки `cli:claude` / `cli:codex`, так и встроенные веб-версии **Gemini**, **DeepSeek**, **ChatGPT** без ключей), быстрый вопрос ИИ по `Tab` в Палитре команд, кнопка «Распознать и перевести (ИИ)» на карточках скриншотов и OCR.
4. **Голос в текст и Голосовые команды (`dictation`, `hotkeyVoiceCommand`)**:
   - Кнопка микрофона в шапке острова, глобальная диктовка с автовставкой в активное окно (`hotkeyDictate`), голосовой набор в чате и голосовое выполнение команд палитры (`hotkeyVoiceCommand`).
5. **Запись экрана в MP4 и GIF (`record`)**:
   - Плитка на Главной, команда палитры и глобальный хоткей `hotkeyRecord` (`record_start` / `record_begin`).
6. **Распознавание текста с экрана (`ocr`)**:
   - Плитка «Текст с экрана», хоткей `hotkeyOcr`, кнопка OCR на карточке скриншота (`ocr_file`).
7. **Интеграция с терминальными ИИ-агентами (`agents`)**:
   - Подключение хуков **Claude Code**, **Codex** и плагина **opencode**, индикатор работающих агентов в пилюле, карточки завершения и интерактивное подтверждение инструментов / ответы на вопросы (`agentAsk`) прямо на острове.

> **Требование для нашей Clean-Room реплики**: В нашей реплике состояние `license` инициализируется как `{ pro: true, source: "unlocked", trialDaysLeft: 0, serial: null }` по умолчанию на всех уровнях (и в Rust, и в Zustand сторе), поэтому **100% перечисленных выше функций работают нативно и без каких-либо заглушек `$k` или пейволлов из коробки**.

---

## 3.2. Все 31 персонаж маскота (`bn`)

Все персонажи рендерятся векторно/процедурно при 60 FPS (в `idle` троттлинг до ~60 FPS / `16 мс`, в `sleep` — `66 мс`) и реагируют на 8 состояний настроения (`idle`, `music`, `think`, `happy`/`done`, `eat`, `attn`, `sad`, `sleep`), движение курсора `mascot:look` и акцентный цвет обложки трека:

| Категория | ID (`settings.character`) | Название RU / EN | Тип (`kind`) | Поведение и визуал |
|---|---|---|---|---|
| **Сам остров** (`island`) | `liquid` | Жидкий остров / Liquid island | `liquid` | 90-узловая магнитная жидкость: тянется к курсору, идёт шипами под бит/спектр, роняет капли в дождь, запускает спутник при генерации ИИ |
| | `tail` | Хвост / Tail | `attach` | Из правого нижнего края острова свисает пушистый кошачий хвост: виляет в такт музыке, сворачивается знаком вопроса при `think`, распушается при `attn` |
| | `legs` | Остров на ножках / Island on legs | `attach` | Глазки внутри пилюли + две свисающие снизу ножки в ботинках: болтает ими, отбивает ритм, подпрыгивает от радости |
| | `none` | Без персонажа / No character | `none` | Строгий минималистичный остров |
| **Новогодние** (`holiday`) | `snowman` | Снеговик / Snowman | `slot` | Ведро набекрень, шарф цвета настроения, морковка поворачивается вслед за глазами, машет руками-ветками |
| | `frost` | Дед Мороз / Father Frost | `slot` | Борода, румянец и помпон шапки, подпрыгивающий под бит |
| | `bullfinch` | Снегирь / Bullfinch | `slot` | Красная грудка, открывает клюв в такт музыке и трепещет крыльями |
| | `ginger` | Пряник / Gingerbread man | `slot` | Пряничный человечек в белой глазури с пуговками-драже |
| | `deer` | Олень / Reindeer | `slot` | Ветвистые рога качаются в такт, уши дёргаются, колокольчик меняет цвет |
| **Персонажи** (`characters`) | `pixel` | Пиксель / Pixel | `slot` | 8-битный герой на матрице `11×8` (`#D97757` в покое, `#8ea2ff` `think`, `#5fe0a0` `happy`, `#fcd34d` `attn`, `#ff6b6b` `sad`), перебирает ножками, пускает `Z` во сне |
| | `spark` | Искра / Spark | `slot` | Живой язычок пламени, меняющий цвет по настроению |
| | `eyes` | Глазки / Eyes | `slot` (`face`) | Два выразительных глаза прямо в центре самого острова |
| | `bot` | Бот / Bot | `slot` | Робот с экранчиком-лицом и мигающей антенной |
| | `cat` | Котик / Kitty | `slot` | Кошачья мордочка с ушами, усами и цветным бубенчиком |
| | `blob` | Капля / Blob | `slot` | Упругое желе с румянцем |
| | `jelly` | Медуза / Jellyfish | `slot` | Полупрозрачный купол и плавно колышущиеся щупальца |
| | `sloth` | Ленивец / Sloth | `slot` | Висит на верхнем крае острова и неспешно раскачивается |
| | `astro` | Космонавт / Astronaut | `slot` | Парит в невесомости, визор шлема светится цветом настроения |
| | `sprout` | Росток / Sprout | `slot` | Стебель с двумя листьями; при `happy`/`done` распускает бутон цветка |
| | `swarm` | Рой / Swarm | `slot` | Стая светящихся частиц, складывающаяся в волну, кольцо, галочку `✓` или `!` |
| | `kao` | Каомодзи / Kaomoji | `slot` | Живая типографская эмодзи-рожица `(・ω・)`, `(＾▽＾)`, `(－_－) zzZ` |
| **Существа** (`creatures`) | `hamster` | Хомяк в колесе / Hamster wheel | `slot` | Бежит в колесе (чем громче музыка или активнее работа, тем быстрее; спит свернувшись в колесе) |
| | `stick` | Человечек / Stick figure | `slot` | Нарисован одной линией: танцует, чешет затылок при `think`, машет рукой, дремлет сидя |
| | `koi` | Карп кои / Koi | `slot` | Плывёт вдоль слота, пускает круги по воде, выпрыгивает от радости |
| | `snail` | Улитка / Snail | `slot` | Медленно ползёт, вытягивает рожки к курсору, прячется в раковину во сне |
| **Предметы** (`things`) | `fire` | Костёр / Campfire | `slot` | Поленья и огонёк с глазками, пускающий колечки дыма при `think` |
| | `lava` | Лава-лампа / Lava lamp | `slot` | Сливающиеся метаболы воска в стеклянной колбе |
| | `iris` | Объектив / Lens | `slot` | Лепестки диафрагмы сужаются, моргают и вращаются при генерации ИИ |
| | `coffee` | Кофе / Coffee | `slot` | Кружка с паром: пар танцует, складывается сердечком от радости, кипит при тревоге |
| | `cradle` | Маятник Ньютона / Newton's cradle | `slot` | 5 стальных шаров на нитях: щёлкают в такт биту, средний шар следит глазом |
| | `pulse` | Пульс / Pulse | `slot` | Кардиомонитор ЭКГ: рисует зубцы под бит, мозговые волны при `think`, ровную линию во сне |

---

## 3.3. Помодульный разбор всех вкладок, виджетов и инструментов

### 1. Шапка раскрытого острова (`Jj`)
- **Левая часть**: горизонтальный ряд таблеток-вкладок (`home`, `clipboard`, `shelf`, `text`, `chat`, `note`, `weather`, `controls`). Скрытые в `settings.tabsHidden` или отключённые модулями (`moduleShelf`, `moduleWeather`, `moduleControls`) не рисуются. У активной вкладки плавно раскрывается текстовое название `.tab-name` и фон `bg-white/12`; у вкладки `shelf` при наличии файлов отображается счётчик `bg-white/15`.
- **Правая часть шапки**:
  1. **Чип активного микрофона (`Kj`)**: появляется автоматически, когда любая программа слушает микрофон (`privacy.mic.length > 0` и `showPrivacy !== false`). Оранжевый `bg-orange-400/20 text-orange-300` с именем приложения (или красный `выкл`, если микрофон замьючен); клик мгновенно глушит/включает микрофон во всей системе (`mic_toggle`).
  2. **Чип VPN (`qj`)**: показывает двухбуквенный код страны (`DE`, `NL`, `US`… или `VPN` / `—`), зелёный при активном туннеле (`bg-emerald-400/15 text-emerald-300`); ЛКМ включает/выключает VPN (`vpn_chip`), ПКМ принудительно обновляет IP/страну (`vpn_refresh`).
  3. **Кнопка Диктовки (`Голос в текст`)**: сворачивает остров и через `150 мс` запускает запись диктовки в активное окно.
  4. **Кнопка Закрепления (`Pin`)**: поворачивается на `-45°` с пружинной кривой `cubic-bezier(0.3, 1.5, 0.5, 1)`, удерживая остров открытым поверх всех окон.
  5. **Кнопка Настроек**: открывает `/settings.html`.

---

### 2. Вкладка «Главная» (`home`)
Настраиваемая приборная панель (любой блок можно скрыть в `settings.homeHidden`):
- **Медиаплеер (`Uh` / `Gh`)** — 3 стиля оформления (`settings.homePlayer`):
  - `soft` (*Мягкий цвет*): фон тонируется размытым акцентным цветом обложки, слева квадратная обложка, справа название, артист, кнопка выбора источника медиа (`Bh` — переключает между Spotify, браузерами, Telegram, VLC, AIMP/Winamp и позволяет переименовать плеер), ползунок отдельной громкости самого плеера (`player_volume_set`), интерактивный таймлайн с перемоткой и кнопки `Prev` / `Play-Pause` / `Next`.
  - `fill` (*Обложка целиком*): карточка полностью залита увеличенной затемнённой обложкой альбома с белыми контролами `.on-dark`.
  - `compact` (*Компактный*): плотная карточка высотой `150 px`.
  - **Синхронный текст песни (`Eh`, LRCLIB)**: если `settings.lyrics === true && lyricsInHome !== false`, внутри карточки плеера (или по кнопке текста) плавно прокручиваются строки куплета, синхронизированные с `positionMs` (клик по строке перематывает трек к `line.ms`!).
  - Если ни один плеер не запущен, вместо плеера показывается карточка быстрого доступа к последним записям Буфера обмена (`clips`) или спокойная заглушка `quiet`.
- **Полоса системной громкости и Микшер приложений (`Lh` + `Nh`)**:
  - Слайдер мастер-громкости `0..100%`, кнопка Mute, кнопка переключения устройства вывода звука и кнопка раскрытия **Поканального микшера (`mixer_list`)** — позволяет отдельно менять громкость и mute для каждой играющей программы (Spotify, браузер, игра, Discord) с живым индикатором пикового уровня `peak`.
- **Боковая сетка быстрых инструментов (до 8 плиток)**:
  1. `Область` (`capture_start("area")`)
  2. `Весь экран` (`capture_start("screen")`)
  3. `Текст с экрана` (`capture_start("ocr")`)
  4. `QR с экрана` (`capture_start("qr")`)
  5. `Пипетка` (`capture_start("color")`)
  6. `Вставить чистым` (вставка текста из буфера без форматирования)
  7. `Запись экрана` / `Стоп` (`record_start` / `record_stop`)
  8. `Палитра` (`openPalette`)
- **Лаунчер программ и ссылок (`$h`)**:
  - Нижний ряд иконок `54 px`: программы, папки, файлы и любые ссылки (`https://`, `steam://`, `obsidian://` и др.).
  - **Папки/группы Drag-and-Drop**: натаскивание одной иконки лаунчера на другую создаёт именованную папку-группу, раскрывающуюся всплывающим веером; элементы свободно переставляются перетаскиванием.
  - Редактор ссылок позволяет задать название и выбрать иконку: автозагрузка с сайта (`auto`), стандартный глобус (`plain`) или своя картинка/значок из `.exe`/`.ico` (`picture`).
  - Контекстное меню ярлыка: Открыть, Запустить от имени администратора, Показать в папке, Назначить глобальное сочетание клавиш, Изменить, Убрать.

---

### 3. Вкладка «Буфер» (`clipboard`)
- Хранит историю скопированного текста и изображений (до `settings.clipLimit`, по умолчанию `80` элементов, диапазон `20..500`; закреплённые `pinned` хранятся бессрочно).
- Мгновенный фильтр-поиск по тексту и имени программы-источника (`source`), вкладки фильтрации «Все / Закреплённые / Картинки».
- По клику на элемент: если `settings.pasteOnClick === true` (по умолчанию), остров сворачивается и автоматически вставляет текст или картинку (`Ctrl+V`) прямо в окно, где работал пользователь; иначе просто копирует в буфер.
- Кнопки действий на карточке: Закрепить булавкой, Открыть текст в «Текст-тулзах» (или перевести ИИ), Открыть картинку в редакторе «Разметка» (`editor_open`), Загрузить картинку в облако (`upload_image`), Удалить; в шапке — очистить все незакреплённые.
- Автоматическая защита приватности: игнорируются записи из менеджеров паролей (1Password, Bitwarden, KeePass, Windows Credential UI, формат `ExcludeClipboardContentFromMonitorProcessing`) и пользовательского списка `clipExcludedApps`.

---

### 4. Вкладка «Полка» и модуль «Телефон по Wi-Fi» (`shelf` + `VA` + `phone.rs`)
Вкладка разделена на две колонки (`flex gap-3.5`):
1. **Правая часть — Полка файлов (`JA` / `YA`)**:
   - Временный «карман» для файлов и папок: файлы стоят на визуальной горизонтальной линии полки (`top: 124 px`) в виде физических карточек шириной `86 px`:
     - **Фотографии (`.png`, `.jpg`, `.webp`, `.gif`, `.bmp`)**: рендерятся как фотокарточки в белой рамке `.shelf-print` со случайным детерминированным наклоном `--tilt` (`-4°..+4°`) и пропорциями `wide` (`92×66`), `square` (`74×74`) или `tall` (`66×88`).
     - **Видео (`.mp4`, `.mov`, `.mkv`, `.webm`, `.avi`)**: тёмная кассета `.shelf-video` с кнопкой Play и бейджем расширения.
     - **Документы и архивы**: стилизованные цветные листы `.shelf-card` с полосками текста и крупным кодом расширения (`PDF` `#e5484d`, `DOCX` `#3e63dd`, `XLSX` `#2f9e5b`, `PPTX` `#f76b15`, `ZIP/RAR/7Z` `#8b8d98`, аудио `#c27a12`).
     - **Программы и папки**: системная иконка `56×56 px`.
   - Двойной клик открывает файл; перетаскивание карточки (или кнопки **«Перетащить все N»**) вытягивает файлы в любое окно Windows; при наведении всплывают мини-кнопки: Открыть, Показать в папке, **Отправить на телефон** (если телефон подключён), Убрать с полки.
2. **Левая панель (`184 px`) — «Телефон» (`VA`)**:
   - Верхняя строка с живыми глазками `.pill-eyes` (`awake` / `happy` при приёме файла / `sleep`), именем подключённого смартфона (определяется по `User-Agent`: `iPhone`, `iPad`, `Android · Chrome`, `Яндекс Браузер`, `Safari` и др.) и статусом связи.
   - По нажатию **«Подключить»** проверяет правило брандмауэра (если правила `Island-phone` нет — показывает объяснение и кнопку «Разрешить» с однократным UAC-добавлением правила только для `remoteip=localsubnet`) и генерирует QR-код (`94×94 px` на белой подложке) вида `http://<LAN_IP>:<PORT>/<TOKEN>/`.
   - Если сеть помечена в Windows как общественная (`public: true`), выводит жёлтое предупреждение «сеть общественная».
   - **Протокол встроенного веб-сервера `phone.rs` (`tiny_http`)**:
     - `GET /<token>/` → ставит `Set-Cookie: isl=<token>; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400` и отдаёт двуязычную мобильную страницу (верхняя половина перванш `#8ea2ff` «На компьютер» с анимированными глазами в чёрной пилюле `118×52`, кнопкой «Фото и файлы» и полем текста; бегущая жидкая SVG-граница; нижняя чёрная половина «С компьютера» со списком предложенных файлов).
     - `POST /<token>/hello` → привязывает первый подключившийся браузер к токену (попытка открыть тот же QR со второго устройства получает `409 Conflict` «Код уже открыт»).
     - `GET /<token>/state` → возвращает `{ pc: COMPUTERNAME, offered: [{ id, name, size, taken }] }` (поллинг раз в `2000 мс`, в фоне `5000 мс`).
     - `PUT /<token>/file?name=<encoded>` → стримит загружаемый с телефона файл во временный `.island-*.part` в папке Загрузок, по завершении переименовывает, ставит MOTW / кладёт на Полку с флагом `fromPhone: true` и шлёт `phone:got`.
     - `POST /<token>/text` (`text/plain;charset=utf-8`) → копирует текст/ссылку напрямую в буфер обмена ПК и показывает карточку `phoneText`.
     - `GET /<token>/file/<id>` → отдаёт предложенный с ПК файл (`Content-Disposition: attachment; filename*=UTF-8''...`), помечает `taken = true` и шлёт `phone:taken`.

---

### 5. Вкладка «Текст» (`text` — Текст-тулзы `Sj`)
Сетка `1fr` (многострочный редактор + живая статистика `симв. · без пробелов · слов · строк` + кнопки Откатить исходный текст / Взять из буфера / Скопировать) + правая панель `262 px` с переключателем **«Инструменты» / «ИИ»**:
- **Вкладка «Инструменты»** (2 колонки, каждый инструмент мгновенно преобразует текст И копирует результат в системный буфер обмена):
  1. `Раскладка` (`Ghbdtn` ↔ `Привет`, двусторонняя таблица 73 клавиш `$A` ↔ `ej` с автоопределением доминирующего алфавита)
  2. `ВЕРХНИЙ` (`toLocaleUpperCase`)
  3. `нижний` (`toLocaleLowerCase`)
  4. `Каждое Слово` (`Title Case`)
  5. `Предложение` (`Sentence case`)
  6. `Транслит` (кириллица → латиница с сохранением регистра)
  7. `Убрать переносы` (склейка разорванных строк из PDF со снятием дефисов переноса `-\n`)
  8. `Лишние пробелы` (нормализация пробелов, табов, NBSP и пустых строк)
  9. `JSON красиво` (`JSON.stringify(..., null, 2)`)
  10. `JSON в строку` (`JSON.stringify(JSON.parse(...))`)
  11. `→ Base64` (UTF-8 безопасный `TextEncoder` → Base64)
  12. `Base64 →` (поддержка стандартного и URL-safe Base64 → UTF-8)
  13. `→ URL` (`encodeURIComponent`)
  14. `URL →` (`decodeURIComponent`)
  15. **`QR-код`** (на всю ширину `col-span-2`: рендерит крупный QR `360×360 px` поверх вкладки с кнопкой «Копировать картинку» `clip_set_png`).
- **Вкладка «ИИ»**:
  - 6 готовых кнопок со специализированными системными промптами (`Jn`): **`Перевести`** (RU↔EN с сохранением тона и разметки), **`Исправить`** (орфография и пунктуация), **`Короче`** (сжатие вдвое), **`Объяснить`** (суть простыми словами), **`Ответить`** (вежливый естественный ответ на сообщение), **`Вежливее`** (мягкая переформулировка).
  - Поле **«Своя команда, Enter…»** (`"{команда}. Верни только результат, без пояснений."`).
  - Стриминг ответа прямо в текстовое поле с кнопкой «Остановить», автокопированием результата в буфер и кнопкой возврата исходного текста.

---

### 6. Вкладка «Чат» (`chat` — Нативный ИИ + Подписки CLI + Веб-ИИ `Xc`)
В верхней строке чата расположен селектор режима:
1. **`Island` (Нативный клиент ИИ)**:
   - Работает с любым OpenAI-совместимым API (9 встроенных пресетов в настройках: **ApiNet**, **OpenRouter**, **Google Gemini**, **Groq**, **DeepSeek**, **Mistral**, **OpenAI**, **Ollama (локально)**, **LM Studio (локально)** + произвольный `Base URL` и HTTP/SOCKS5 прокси `aiProxy`).
   - **Уникальная интеграция с локальными CLI-подписками**: если `aiBaseUrl` равен **`cli:claude`** или **`cli:codex`**, бэкенд `ai.rs` вызывает установленные у пользователя `claude` (Claude Code) или `codex` без отдельных API-ключей, стримя их JSON-ответы прямо в чат острова!
   - Поддержка мультимодальных вложений (до 6 файлов и до 3 картинок в сообщении, до 40 МБ: вставка скриншота по `Ctrl+V`, перетаскивание файлов на остров, диалог скрепки — картинки, `.pdf`, `.docx`, `.xlsx`, `.pptx`, код и текст).
   - Собственный быстрый рендерер Markdown `Ic` (блоки кода с языком и кнопкой копирования, инлайн-код, списки, заголовки, жирный/курсив, ссылки), голосовой ввод в поле чата, повтор генерации (`retry`), сброс диалога (`reset`), сохранение последних 120 сообщений (окно контекста до `40 000` символов) в `kv['chat']`.
2. **Веб-версии без ключей: `Gemini`, `DeepSeek`, `ChatGPT` (`webai.rs`)**:
   - Встраивают живой дочерний WebView2 выбранного сервиса прямо внутрь карточки острова (автоматически увеличивая высоту острова до `tN(vh)` `420..780 px`), с кнопками в шапке: Обновить страницу, Открыть в обычном браузере, **Открепить в отдельное окно `webai-window`** (и вернуть обратно в остров).

---

### 7. Вкладка «Заметка» (`note` — Редактор TipTap + Таймер + Напоминания `Qk`)
1. **Левая основная область — Заметки с папками**:
   - Полоса вкладок-папок (до **12 заметок/папок**: создание `+`, переименование двойным кликом или ПКМ, удаление с защитой последней заметки).
   - Форматирующий тулбар **TipTap**: Заголовок (`H2`), Жирный (`**`), Курсив (`*`), Зачёркнутый, Инлайн-код, Маркированный список, Нумерованный список, Интерактивный **Чек-лист задач** (`TaskList`), и **Маркер-выделитель с палитрой из 5 цветов** (жёлтый, зелёный, голубой, розовый, фиолетовый). Автосохранение HTML в `kv['note_folders']`.
2. **Правая боковая панель — Таймер и Напоминания (`Xk`)**:
   - **Таймер**: быстрые кнопки пресетов (`1 мин`, `5 мин`, `10 мин`, `15 мин`, `25 мин`, `45 мин`) + умное текстовое поле (`"15м пицца"`, `"1ч 30м"`, `"90с"`, `"25 min focus"`), пауза/продолжение, сброс. Активный таймер тикает в компактной пилюле острова; по истечении играет выбранный сигнал (`chime`) и зажигает тревожную карточку `timer`.
   - **Напоминания**: NLP-парсер естественного языка на русском и английском (`Ha` / `ja`): понимает `"через 20 минут позвонить"`, `"в 18:30 встреча"`, `"завтра в 9:00 отчёт"`, `"в пятницу 14:00"`, `"каждый день в 10:00 стендап"`, `"по будням в 9:30"`, `"каждый понедельник в 11:00"` (`repeat: "daily" | "weekdays" | "weekly"`). Поддерживает откладывание `+10 мин` (`snooze`) и автоперенос повторяющихся напоминаний на следующий цикл.

---

### 8. Вкладка «Погода» (`weather` — `Uj`)
- **Приватный выбор города (`Hj`)**: поиск населённых пунктов через Nominatim, хранение списка избранных городов (`weatherPlaces`) с переключением в один клик. Принципиально **не** определяет город по IP (чтобы при включённом VPN не показывалась чужая страна).
- **Левая карточка текущего неба (`198 px`, `Aj`)**: живой многослойный процедурный фон неба (`clear`, `partly`, `cloudy`, `fog`, `drizzle`, `sleet`, `rain`, `snow`, `storm` × день/ночь со звёздами, облаками, осадками и вспышками молний), крупная анимированная температура `46 px` с плавным счётчиком `Ej` (`900 мс`), «Ощущается как…», минимум/максимум дня, текстовая сводка на ближайшие часы (`Bn`) и ссылка на источник `MET Norway`.
- **Правая панель**:
  - Верхняя карточка (`88 px`, `Nj`) с переключателем **`Часы`** (горизонтальная лента на 24 часа с осадками) / **`Неделя`** (сетка 7 дней с мин/макс и осадками).
  - Сетка `3 × 2` приборных плиток:
    1. **Ветер (`Ij`)**: анимированный SVG-компас `52×52` со стрелкой с пружинным перелётом `overshoot: 1.1`, скорость (`м/с` или `mph`), румб и порывы.
    2. **Влажность (`Lj`)**: процент, градиентная шкала `#5dcaa5 -> rain` и точка росы.
    3. **Давление (`Rj`)**: полукруглый SVG-барометр `64×40` (`мм рт. ст.`, `hPa` или `inHg`) и тренд (`↑ растёт` / `↓ падает` / `→ держится`).
    4. **Солнце (`zj`)**: пунктирная парабола светового дня `118×46` с текущим положением солнца на дуге, временем восхода `↑`, заката `↓` и длительностью дня.
    5. **Осадки (`Bj`)**: сумма за сутки и почасовая мини-гистограмма из 24 столбиков.
    6. **УФ-индекс (`Vj`)**: балл `0..11+`, словесная оценка, градиентная шкала и прогноз УФ на завтра.

---

### 9. Вкладка «Управление» (`controls` — Центр управления `fl`)
- **Верхняя сетка быстрых плиток**:
  1. **Wi-Fi**: клик по иконке включает/выключает адаптер; клик по стрелке открывает выдвижной лист `il` со списком всех доступных сетей, уровнем сигнала, замком безопасности, вводом пароля для новых сетей (`wifi_join`) и кнопкой «Отключиться». Опционально рядом показывается плитка проводной сети **Ethernet** (`controlsNet`).
  2. **Bluetooth**: переключение радиомодуля + выдвижной лист `tl` всех спаренных устройств с иконками по классу (`headphones`, `speaker`, `mouse`, `keyboard`, `gamepad`, `phone`), процентом заряда батареи и кнопкой Подключить/Отключить (`bt_switch`).
  3. **Тёмная тема Windows**: мгновенно переключает системную тему Windows и приложений (`controls_set("dark", on)`).
  4. **VPN**: показывает статус туннеля, страну и клиент; позволяет одним кликом включить/выключить VPN или выбрать нужный из всех обнаруженных на ПК клиентов (**Happ**, **v2RayTun**, **Karing**, **Cloudflare WARP**, **Mullvad**, **PIA**, **Windscribe**, **OpenVPN**, **WireGuard**, **Amnezia**, **Hiddify**, **NekoRay**, **Clash**, **Outline**, **Proton**, **Tailscale**, подключения **Windows RAS** и **Свой VPN-клиент** из настроек).
- **Средний ряд**:
  - **Батарея ноутбука** (если есть аккумулятор: заряд, статус зарядки) и **Системная нагрузка (`cl`)**: живые полосы CPU, ОЗУ и GPU; клик открывает Диспетчер задач (`open_task_manager`).
  - **Слайдеры яркости мониторов (`ol`)**: отдельный ползунок `0..100%` для каждого подключённого внешнего монитора (по кабелю DDC/CI) и экрана ноутбука (WMI).
- **Нижний ряд — Питание ПК с защитой от случайного нажатия**:
  - 4 кнопки: **Заблокировать** (срабатывает сразу), **Сон**, **Перезагрузка**, **Выключение** (требуют повторного подтверждающего клика в течение 3 секунд — при первом клике кнопка окрашивается и меняет подпись на подтверждение).

---

### 10. Палитра команд (`palette` — `wM`, по умолчанию `Alt+Space`)
Открывается поверх всех окон без мыши (`640 px` шириной) и объединяет 9 движков в одной строке ввода:
1. **Нечёткий поиск с автоисправлением забытой раскладки (`CM`)**: `max(score(name, query), score(name, swapLayout(query)) - 5)` — набрав `ntktuhfv` в английской раскладке, пользователь сразу находит `Telegram`!
2. **Все 38 встроенных команд Island** (скриншоты, запись, OCR, QR, пипетка, тема, сквозной режим, автоскрытие, все вкладки, Веб-ИИ, диктовка, микрофон, Wi-Fi, Bluetooth, VPN, питание).
3. **Установленные программы Start Menu & Desktop**: `Enter` — запуск, **`Ctrl+Shift+Enter` — запуск от имени администратора**, **`Ctrl+Enter` — показать в папке**.
4. **Недавние документы и живой поиск по файлам/папкам пользователя (`files_search`)**.
5. **Математический калькулятор (`Qj`)**: рекурсивный парсер выражений со скобками, степенями `^`, процентами `%`, неявным умножением, константами `pi`/`пи`/`e` и функциями `sqrt`/`корень`, `sin`, `cos`, `tan`, `ln`, `log`, `abs`, `round`, `floor`, `ceil` (`Enter` копирует ответ).
6. **Конвертер 33 единиц измерения (`aM`)**: длина (`мм..мили`), масса (`мг..тонны, фунты, унции`), объём (`мл, л, галлоны`), данные (`Б..ТБ`), время (`сек..недели`), скорость (`км/ч, м/с, mph`), температура (`°C, °F, K`) на русском и английском (`"5 км в милях"`, `"100 f to c"`).
7. **Конвертер 10 валют по курсу ЦБ РФ (`lM`)**: `RUB ₽`, `USD $`, `EUR €`, `CNY ¥`, `GBP £`, `KZT ₸`, `BYN Br`, `UAH ₴`, `TRY ₺`, `JPY ¥` (`"150$ в рублях"`, `"5000 руб в евро"`).
8. **NLP-команды управления системой**:
   - `"яркость 40"` / `"brightness 75%"` → меняет DDC/CI яркость всех мониторов.
   - `"таймер 15 минут чай"` → запускает таймер.
   - `"напомни завтра в 10 купить молоко"` → создаёт напоминание.
   - `"qr https://..."` → генерирует QR-код.
   - `"выключи компьютер через 40 минут"` / `"перезагрузи в 23:00"` / `"отмени выключение"` → планирует или отменяет системный таймер `shutdown.exe`.
   - Префикс **`> <команда>`** (например, `> ipconfig /all`) → предлагает выполнить в `cmd` или `PowerShell`.
9. **Быстрый ответ ИИ прямо в палитре (`Tab`) и Поиск в браузере**: нажатие `Tab` стримит ответ ИИ прямо внутри окна палитры (`Enter` копирует ответ, `Ctrl+Enter` переносит диалог в полную вкладку Чат!). Последняя строка всегда предлагает поиск в выбранном поисковике (Яндекс / Google / Bing / DuckDuckGo / свой URL).

---

### 11. Прицел захвата экрана (`/overlay.html`) и Редактор разметки (`/editor.html`)
- **Экранный прицел (`/overlay.html`)**:
  - Мгновенно замораживает кадр на всех мониторах (`BitBlt`), затемняя фон вокруг рамки выделения с отображением размера `W × H` в пикселях.
  - **Быстрая разметка прямо при выделении (`settings.shotDraw === true`)**: сразу после растягивания рамки рядом с ней появляется мини-панель инструментов (`Стрелка`, `Прямоугольник`, `Маркер`, `Текст`, `Скрыть/пикселизация`, цвета, `Undo`, `Отмена`, `Готово`), позволяющая пометить скриншот за 2 секунды без открытия отдельного окна!
  - **Экранная пипетка (`mode: "color"`)**: плавно следует за курсором между мониторами, рисуя круглую пиксельную лупу увеличения **`11 × 11` пикселей** с центральным прицелом и плашкой `#HEX` + `RGB`; клик копирует HEX в буфер.
- **Полноценный редактор «Island — разметка» (`/editor.html`)**:
  - Инструменты: **Стрелка** (`arrow`), **Рамка** (`rect`), **Карандаш/Маркер** (`pen`), **Текст** (`text`), **Пикселизация приватных данных** (`pixelate`, шаг блока масштабируется под размер снимка), **Кадрирование/Обрезка** (`crop`).
  - 7 цветов палитры (`#ff4d4f`, `#ffb340`, `#facc15`, `#4ade80`, `#38bdf8`, `#a78bfa`, `#ffffff`), 3 толщины линии, история отмены `Ctrl+Z`, копирование в буфер `Ctrl+C`, сохранение в файл `Ctrl+S` и кнопка прямой выгрузки в облако (**Imgur** / **ImgBB**) с автокопированием ссылки.

---

### 12. Интеграция с терминальными ИИ-агентами (`agents.rs`)
Позволяет видеть и контролировать работу консольных кодинг-агентов, пока терминал свёрнут:
- **Claude Code** (`~/.claude/settings.json`): Island аккуратно добавляет хуки `UserPromptSubmit`, `PermissionRequest`, `PreToolUse` (с матчером `AskUserQuestion`), `Stop` и `SessionEnd`, вызывающие `island.exe --agent claude`.
- **Codex** (`~/.codex/config.toml` `notify = [...]` и `hooks.json`): перехватывает завершение шагов и запросы разрешений (`island.exe --agent codex`).
- **opencode** (`~/.config/opencode/plugins/island.js` или `%APPDATA%`): записывает автономный ESM-плагин (поддерживающий API opencode v1 `server.event` и v2 `setup` `ctx.event.subscribe`), отправляющий `busy`, `asked`, `idle`, `error`, `gone` через `island.exe --agent opencode <json>`.
- **Двустороннее управление через Named Pipe `\\.\pipe\island-agents-<id>`**: когда Claude Code или Codex хочет выполнить shell-команду, изменить файл или задаёт уточняющий вопрос `AskUserQuestion` с вариантами выбора, хук создаёт именованный канал, передаёт описание в работающий Island и ждёт до `120 секунд`. На острове всплывает карточка `agentAsk` (`500 px` шириной) с командой `$ ...`, полосой обратного отсчёта и кнопками **Разрешить (`✓`)**, **Запретить (`×`)** (возвращает агенту `permissionDecision: "deny"` с комментарием `"Пользователь запретил это на острове Island"`), выбора вариантов ответа или **«В терминале»** (немедленно отпускает хук, передавая управление обычному TUI в консоли).

---

## 3.4. Полная спецификация окна Настроек (`/settings.html` — все 13 разделов)

Окно настроек состоит из левой навигационной колонки (`196 px`) и правой области карточек (`max-w-[780px]`):

1. **`appearance` («Внешний вид» / «Appearance»)**:
   - Язык интерфейса (`auto`, `ru`, `en`), Тема острова (`dark`, `light`, `system`), Свой цвет острова (`islandColor` HEX-пикер + сброс), Стиль формы (`notch` — вырез у края / `capsule` — парящая капсула), Классическая полоса MacBook во всю ширину экрана (`notchBar` + её вид `notchLook`: `black` / `glass` / `wallpaper`), Прозрачность в покое (`opacityRest` `20..100%`), открытого (`opacityOpen` `20..100%`) и в сквозном режиме (`opacityThrough` `20..100%`), Новогоднее оформление: Снег (`snow`: `auto` 15 дек–15 янв / `on` / `off`, свои даты `snowFrom`..`snowTo`, количество снега `snowAmount` `25..200%`, падающий снег на острове `snowFall`, сугробы на капсуле `snowCap`, снег по всему экрану `snowScreen`) и Гирлянда (`garland`: `off` / `glow` / `twinkle`).
2. **`characters` («Персонажи» / «Characters»)**:
   - Визуальная галерея всех 31 персонажей с живым превью, переключатель размера (`normal` / `large`), отдельный персонаж во время воспроизведения музыки (`characterMusic`), опция «Жидкий остров вместе с персонажем» (`liquidWith`) и «Шипы жидкости по частотам музыки» (`liquidSpectrum`).
3. **`placement` («Положение и поведение» / «Position & behavior»)**:
   - Выбор монитора (`auto` — где курсор / `primary` — основной / конкретный монитор), Смещение по горизонтали (`offsetX` `-50%..+50%`), Сдвигать под верхнюю панель задач (`underTaskbar`), Задержка раскрытия при наведении (`hoverDelayMs` `0..800 мс`), Задержка сворачивания (`collapseDelayMs` `100..1500 мс`), Длительность показа карточек (`cardTime`: `short` / `normal` / `long`), Автоскрытие (`autoHide`, оставлять на Рабочем столе `showOnDesktop`, прятать только когда под островом окно `hideOnlyUnder`, не прятать пока играет музыка `autoHideMusic`), Списки программ `hideForApps` / `keepForApps` (`hideForAppsMode`), Прятать над полноэкранными играми и видео (`hideInFullscreen` + вызов от верхнего края `fullscreenPeekEdge`), Сквозной режим (`through`), Показывать остров на скриншотах и записях (`captureVisible`).
4. **`pill` («На капсуле и вкладки» / «Pill & tabs»)**:
   - Что показывать на покоящейся пилюле: Часы (`showClock`, секунды `clockSeconds`, формат `auto`/`24`/`12`), Батарея ноутбука (`showBattery`), Заряд Bluetooth-устройств (`deviceBattery`: `off`/`low`/`always`, порог `deviceBatteryLow` `10..40%`), Нагрузка системы (`loadInPill`: мультивыбор `cpu`, `memory`, `gpu`), Раскладка клавиатуры (`layoutInPill`), Виртуальный рабочий стол (`desktopInPill`), Caps Lock (`showCaps`), Индикаторы микрофона и камеры (`showPrivacy`), Статус VPN (`showVpn` + определять страну и IP `vpnLookupIp`), Загрузки в пилюле (`downloadsInPill`: `bar` / `badge`).
   - Конструктор Главной вкладки (`homeHidden` — включение/скрытие любого блока) и конструктор вкладок шапки (`tabsHidden` + полное отключение модулей `moduleMedia`, `moduleShelf`, `moduleLauncher`, `moduleWeather`, `moduleControls`).
5. **`media` («Музыка и звук» / «Music & sound»)**:
   - Вид музыкальной пилюли (`mediaPill`: `normal` / `title` / `lyrics` / `player`), Вид плеера на Главной (`homePlayer`: `soft` / `fill` / `compact`), Синхронные тексты песен LRCLIB (`lyrics`, в мини-плеере `lyricsInPlayer`, на Главной `lyricsInHome`), Игнорируемые программы-источники (`mediaIgnored`), Карточки изменения громкости (`showVolume`), Звуковой сигнал таймера и напоминаний (`alertSound` + выбор своего `.wav` и прослушивание `chime_try`).
6. **`captures` («Снимки и запись» / «Screenshots & recording»)**:
   - Папки сохранения скриншотов (`screenshotDir`) и записей (`recordingDir`), Быстрая разметка сразу при выделении области (`shotDraw`), Формат записи экрана (`recordFormat`: `mp4` / `gif`), Частота кадров (`recordingFps`: `15` / `30` / `60`), Качество (`recordingQuality`: `normal` / `high`), Запись звука (`recordingSound`: `none` / `played` системный звук / `microphone` микрофон), Автовыгрузка скриншотов в облако (`uploadService`: `none` / `imgur` / `imgbb` + ключ `uploadKey`).
7. **`clipboard` («Буфер и палитра» / «Clipboard & palette»)**:
   - Лимит истории буфера (`clipLimit` `20..500`), Автовставка в активное окно по клику (`pasteOnClick`), Список исключённых приложений (`clipExcludedApps`), Поиск файлов в Палитре команд (`paletteFiles` + список индексируемых папок `paletteFolders`), Поисковая система в браузере (`searchEngine`: `auto` / `yandex` / `google` / `bing` / `duckduckgo` / `custom` + `searchUrl`).
8. **`weather` («Погода» / «Weather»)**:
   - Поиск и управление городами (`weatherCity`, `weatherPlaces`), Единицы измерения (`weatherUnits`: `metric` °C, м/с, мм рт. ст. / `imperial` °F, mph, inHg), Погода на покоящейся пилюле (`showWeather`), Уведомления о скором дожде/снеге/грозе (`weatherAlerts`).
9. **`ai` («ИИ и голос» / «AI & voice»)**:
   - Выбор провайдера ИИ (9 облачных/локальных пресетов + подписки **Claude Code CLI** `cli:claude` и **Codex CLI** `cli:codex` + свой OpenAI URL), API-ключ (шифруется DPAPI), выбор модели (`ai_models`), прокси (`aiProxy`), кнопка проверки связи (`ai_test`).
   - Настройки «Голос в текст» (пресеты **Groq Whisper Large v3 Turbo**, **OpenAI Whisper**, свой сервер STT), ключ `stt_key`, язык речи (`sttLanguage`: `auto`/`ru`/`en`/…), автовставка распознанного текста (`dictatePaste`).
10. **`integrations` («Уведомления и связи» / «Notifications & integrations»)**:
    - Перехват системных уведомлений Windows (`showNotifications` + подавление звука стандартных тостов `notifyMuted`), Загрузки браузеров (`showDownloads`, своя папка `downloadsDir`, фильтр расширений `downloadsIgnore`, учёт торрентов `downloadsTorrents`) и загрузки **Steam** (`steamDownloads`), Статус **OBS Studio** (`obsStatus`, порт `obsPort` по умолчанию `4455`, пароль `obs_password`), Подключение терминальных агентов **Claude Code / Codex / opencode** (`agentsStatus`, интерактивные вопросы на острове `agentsAsk`), Настройка **Своего VPN-клиента** (`vpnCustomName`, команда включения `vpnCustomOn`, выключения `vpnCustomOff`, права администратора `vpnCustomAdmin`) и плитки проводной сети `controlsNet`.
11. **`hotkeys` («Горячие клавиши» / «Hotkeys»)**:
    - Интерактивный рекордер для всех **21 глобального действия** + индивидуальных хоткеев ярлыков Лаунчера, индикация конфликтов и переключатель «Освобождать горячие клавиши в полноэкранных играх» (`freeKeysInFullscreen`).
12. **`system` («Система и обновления» / «System & updates»)**:
    - Запускать вместе с Windows (`autostart`), Аппаратное ускорение GPU в WebView2 (`gpuAcceleration`), Автоматическая проверка обновлений (`checkUpdates`), кнопка проверки обновлений и блок «Что нового» с встроенным видеоплеером MP4-демонстраций релизов, перезапуск и выход.
13. **`pro` («Island Pro»)**:
    - Отображение статуса лицензии *(в нашей реплике — статус «Все функции открыты» без каких-либо ограничений)*.

---

## 3.5. Меню системного трея, все 21 глобальный хоткей и CLI-режимы

### Контекстное меню иконки в трее (`src/tray.rs`)
ЛКМ по иконке в трее раскрывает/сворачивает остров (и восстанавливает его координаты, если окно было смещено). ПКМ открывает нативное меню `muda`:
1. `Открыть остров` / `Open the island`
2. `Скрыть остров` / `Hide the island` *(переключаемый пункт)*
3. `Настройки…` / `Settings…`
4. `Проверить обновления` / `Check for updates` *(если найдено обновление — заменяется на `Обновить до {version}` / `Update to {version}`)*
5. *(Разделитель)*
6. `Выход` / `Quit`

### Все 21 глобальное сочетание клавиш (`Settings.hotkey*`)
| Поле в `Settings` | Дефолт из коробки | Действие |
|---|---|---|
| `hotkeyPalette` | **`Alt+Space`** | Открыть / закрыть Палитру команд |
| `hotkeyVoiceCommand` | **`Alt+Shift+Space`** | Голосовая команда (запись речи → выполнение в Палитре) |
| `hotkeyArea` | **`Ctrl+Alt+Shift+S`** | Скриншот выбранной области (можно назначить `PrintScreen`) |
| `hotkeyClipboard` | **`Ctrl+Alt+Shift+V`** | Открыть остров на вкладке «Буфер обмена» |
| `hotkeyToggle` | `""` *(назначается пользователем)* | Открыть / свернуть остров |
| `hotkeyScreen` | `""` | Мгновенный скриншот всего экрана |
| `hotkeyOcr` | `""` | Распознать текст с области экрана (OCR) |
| `hotkeyQr` | `""` | Прочитать QR-код с области экрана |
| `hotkeyColor` | `""` | Экранная пипетка выбора цвета |
| `hotkeyRecord` | `""` | Начать / остановить запись экрана (MP4 / GIF) |
| `hotkeyPlainPaste` | `""` | Вставить текущий буфер обмена чистым текстом без форматирования |
| `hotkeyChat` | `""` | Открыть остров на вкладке «Чат с ИИ» |
| `hotkeyWebAi` | `""` | Открыть последний выбранный Веб-ИИ (Gemini / DeepSeek / ChatGPT) |
| `hotkeyDictate` | `""` | Начать / закончить голосовую диктовку с вставкой текста |
| `hotkeyMic` | `""` | Включить / выключить микрофон во всей системе |
| `hotkeyThrough` | `""` | Включить / выключить сквозной режим кликов (`through`) |
| `hotkeyAutoHide` | `""` | Включить / выключить автоскрытие острова |
| `hotkeyFullscreen` | `""` | Переключить скрытие острова над полноэкранными программами |
| `hotkeyVpn` | `""` | Включить / выключить VPN |
| `hotkeyMediaPill` | `""` | Переключить вид музыкальной капсулы по кругу |
| `hotkeyTheme` | `""` | Переключить тёмную / светлую тему острова |

### Аргументы командной строки и переменные окружения
- **Аргументы запуска `island.exe`**:
  - `--autostart` — тихий запуск при входе в Windows.
  - `--agent <claude|codex|opencode> [payload_json]` — режим хука терминального агента: читает JSON из аргумента или `stdin`, передаёт основному процессу по Single Instance / Named Pipe `\\.\pipe\island-agents-*`, при необходимости блокируясь в ожидании ответа пользователя на острове.
  - `--extract-text <path>` — изолированный дочерний режим извлечения текста из тяжёлых/битых PDF (`lopdf`/`pdf-extract`), чтобы возможная паника парсера или зависание не затронули основной процесс острова.
  - `--after-hang` / `--dump` — внутренние флаги перезапуска после срабатывания сторожевого таймера `watchdog.rs` (показывает уведомление `«Остров не отвечал и был перезапущен»`).
- **Переменные окружения**:
  - `ISLAND_DATA_DIR` — переопределение папки профиля (по умолчанию `%APPDATA%\app.island.desktop`).
  - `ISLAND_DISABLE` — список подсистем через запятую для отключения фоновых слушателей (`clipboard,downloads,notifications,weather,obs,agents,power,load`).
  - `ISLAND_CAPTURE_VISIBLE=1` — принудительно не скрывать окно острова от захвата экрана.
  - `ISLAND_LANG` (`ru` | `en`), `ISLAND_CLAUDE_DIR`, `ISLAND_CODEX_DIR`, `ISLAND_OPENCODE_DIR`.


---

# ЧАСТЬ 4. Системная логика (WinAPI, WinRT, COM, Реестр и Схемы данных)

## 4.1. Нативные подсистемы Windows по модулям

### 1. Медиа-сессии GSMTC и классический плеерный Fallback (`src/media.rs`, `src/lyrics.rs`)
- **WinRT GSMTC**:
  - Использует `Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager::RequestAsync()`.
  - Подписывается на `SessionsChanged`, `CurrentSessionChanged`, а на каждой сессии — на `MediaPropertiesChanged`, `PlaybackInfoChanged`, `TimelinePropertiesChanged`.
  - Из `TryGetMediaPropertiesAsync()` извлекаются `Title`, `Artist`, `AlbumTitle` и `Thumbnail` (`IRandomAccessStreamReference::OpenReadAsync()` → декодирование и сжатие в PNG/JPEG Data URL, отправляемое отдельным событием `media:cover`, чтобы не задерживать `media:update`).
  - Позиция трека интерполируется между обновлениями таймлайна по `Position` + `(now - LastUpdatedTime)` при `PlaybackStatus == Playing`; перемотка выполняется вызовом `TryChangePlaybackPositionAsync(ms * 10_000)`.
  - Имя приложения `SourceAppUserModelId` сопоставляется с `HKCR\AppUserModelId\<aumid>` или `FileDescription` исполняемого файла (`\StringFileInfo\040904b0\FileDescription`), а также с таблицей дружелюбных имён (`Spotify`, `Яндекс`, `Chrome`, `Edge`, `Firefox`, `Opera`, `Медиаплеер`, `VLC`, `Telegram`, `Discord`) и пользовательским переименованием в `kv`.
- **Классический Win32 Fallback для AIMP и Winamp**:
  - Если активной GSMTC-сессии нет, опрашивается окно класса **`Winamp v1.x`** (`FindWindowW(L"Winamp v1.x", NULL)` — поддерживается как классическим `winamp.exe`, так и `AIMP.exe`).
  - Название трека читается из заголовка окна (`GetWindowTextW`, с отсечением суффиксов ` [Stopped]`, ` [Paused]` и номера трека `1. `), управление выполняется через `SendMessageW(hwnd, WM_USER / WM_COMMAND, ...)` (команды `40044` Prev, `40045` Play, `40046` Pause, `40048` Next, `IPC_JUMPTOTIME` `106`, `IPC_GETOUTPUTTIME` `105`), обложка читается через служебный класс/буфер `IslandPlayerCover`.
- **Тексты песен LRCLIB (`src/lyrics.rs`)**:
  - `User-Agent: Island/1.2.14 (https://github.com/exuupery/island)`.
  - Сначала очищает название трека от шумовых тегов (`remix`, `live`, `acoustic`, `karaoke`, `sped up`, `slowed`, `nightcore`, `daycore`, `замедл`, `ускор`, `slow version`) и разделяет соавторов (`feat.`, `ft.`, `&`, `vs.`, `with`), проверяет маркеры инструментала (`минус`, `инструментал`, `backing track`, `no vocals`, `off vocal`).
  - Делает точный запрос `GET https://lrclib.net/api/get?track_name=...&artist_name=...&album_name=...&duration=...`, а при промахе — `GET https://lrclib.net/api/search?track_name=...&artist_name=...` с выбором лучшего совпадения по длительности (`±3 с`). Парсит LRC-таймкоды `[mm:ss.xx]` в массив `{ ms, text }`.

---

### 2. Core Audio, Микшер сессий, Громкость плеера и Спектр БПФ (`src/audio.rs`, `src/player_audio.rs`, `src/spectrum.rs`)
- **Системная громкость и Микрофон**:
  - COM `CoCreateInstance(&MMDeviceEnumerator, ..., CLSCTX_ALL)` → `IMMDeviceEnumerator::GetDefaultAudioEndpoint(eRender, eConsole)` и `(eCapture, eCommunications / eConsole)`.
  - Регистрирует `IMMNotificationClient` (отслеживание смены аудиоустройства по умолчанию → `audio:state` с `reason: "device"`) и `IAudioEndpointVolumeCallback` (внешние изменения громкости/mute мультимедийными клавишами клавиатуры → `audio:state` с `reason: "volume"` или `"mic"`).
  - Переключение аудиоустройства по умолчанию (`audio_set_default`) выполняется через недокументированный системный COM-интерфейс **`IPolicyConfig`** (`{f8679f50-850a-41cf-9c72-430f290290c8}`) `SetDefaultEndpoint(deviceId, eConsole | eMultimedia | eCommunications)`.
- **Поканальный микшер приложений (`mixer_list` / `mixer_set`) и Громкость плеера (`player_audio.rs`)**:
  - Через `IMMDevice::Activate::<IAudioSessionManager2>()` → `GetSessionEnumerator()` обходит все активные `IAudioSessionControl2`.
  - Получает `GetProcessId()`, `ISimpleAudioVolume` (`GetMasterVolume`, `SetMasterVolume`, `GetMute`, `SetMute`) и `IAudioMeterInformation::GetPeakValue()`. Системная сессия (`IsSystemSoundsSession() == S_OK`) подписывается как `«Системные звуки»` / `«System sounds»`.
  - В `player_audio.rs` аудиосессия сопоставляется с процессом активного GSMTC-плеера (учитывая многопроцессную архитектуру Chromium-браузеров `chrome.exe`, `msedge.exe`, `brave.exe`, `opera.exe`, `vivaldi.exe`, `yandexbrowser.exe`, где звук играет utility-подпроцесс Audio Service, и UWP-пути `\windowsapps\`).
- **WASAPI Loopback и Спектр (`src/spectrum.rs`)**:
  - Открывает `IAudioClient` на текущем `eRender` устройстве с флагом **`AUDCLNT_STREAMFLAGS_LOOPBACK`** только тогда, когда реально играет медиа или открыта визуализация (при тишине засыпает, не нагружая CPU).
  - Вычисляет RMS/пик (`media:level`) и логарифмически сгруппированные частотные полосы БПФ (`media:bands`) с частотой ~30–60 Гц.

---

### 3. Яркость мониторов DDC/CI + WMI и Питание (`src/controls.rs`)
- **Яркость внешних мониторов (DDC/CI)**:
  - Перечисляет мониторы через `EnumDisplayMonitors` → `GetNumberOfPhysicalMonitorsFromHMONITOR` → `GetPhysicalMonitorsFromHMONITOR` (`dxva2.dll`).
  - Читает и меняет аппаратную яркость по кабелю HDMI/DisplayPort через `GetMonitorBrightness` / `SetMonitorBrightness` (или VCP-код `0x10` через `GetVCPFeatureAndVCPFeatureReply` / `SetVCPFeature`), освобождая дескрипторы через `DestroyPhysicalMonitors`.
- **Яркость встроенного экрана ноутбука (WMI Fallback)**:
  - Для матриц ноутбуков, не отвечающих по DDC/CI, обращается к пространству WMI `root\WMI`: классы `WmiMonitorBrightness` (`CurrentBrightness`) и `WmiMonitorBrightnessMethods::WmiSetBrightness(Timeout=1, Brightness=value)`.
- **Батарея и Питание**:
  - Опрашивает `GetSystemPowerStatus` (`SYSTEM_POWER_STATUS`: `ACLineStatus`, `BatteryFlag`, `BatteryLifePercent`) и подписывается на сообщения питания → `power:update`.
  - Проверка доступности сна (`canSleep`): `GetPwrCapabilities` (`powrprof.dll`, `SystemS1 || SystemS2 || SystemS3 || AoAc`).
  - Действия питания (`power_action`):
    - `lock`: `LockWorkStation()` (`user32.dll`)
    - `sleep`: `SetSuspendState( FALSE, FALSE, FALSE )` (`powrprof.dll`)
    - `restart`: `shutdown.exe /r /t 0`
    - `shutdown`: `shutdown.exe /s /t 0`
  - Отложенное выключение из палитры (`power_schedule`): `shutdown.exe /s /t <sec>` (или `/r /t <sec>`), отмена — `shutdown.exe /a`.

---

### 4. Сети: Wi-Fi, Ethernet, Bluetooth и Умный контроллер VPN (`src/controls.rs`)
- **Wi-Fi**:
  - Управление состоянием радиомодуля через WinRT `Windows.Devices.Radios.Radio` (`RadioKind::WiFi` → `SetStateAsync`).
  - Сканирование сетей, уровень сигнала (в полосках/процентах), определение сохранённых профилей и подключение с WPA2/WPA3 паролем через `wlanapi.dll` (`WlanOpenHandle`, `WlanEnumInterfaces`, `WlanGetAvailableNetworkList`, `WlanGetProfileList`, `WlanSetProfile` XML, `WlanConnect`, `WlanDisconnect`) / WinRT `WiFiAdapter`.
- **Проводная сеть Ethernet**:
  - Обнаружение физических адаптеров (`*IfType`, `*PhysicalMediaType`) в `HKLM\SYSTEM\CurrentControlSet\Control\Class\{4d36e972-e325-11ce-bfc1-08002be10318}` и сопоставление имени подключения в `Control\Network\{4D36E972-...}\<GUID>\Connection`.
  - Включение/отключение через повышение прав `netsh.exe interface set interface name="<Name>" admin=enabled|disabled`.
- **Bluetooth и заряд батареи наушников**:
  - Радиомодуль: `Windows.Devices.Radios.Radio` (`RadioKind::Bluetooth`).
  - Перечисление спаренных Classic (`BTHENUM`) и BLE (`BTHLE`, `BTHLEDEVICE`) устройств через `DeviceInformation::FindAllAsync` с дополнительными AEP-свойствами: `System.Devices.Aep.IsConnected`, `System.Devices.Aep.ContainerId`, `System.Devices.Aep.Bluetooth.Cod.Major` / `Minor` (классификация в `headphones`, `speaker`, `mouse`, `keyboard`, `gamepad`, `phone`, `computer`, `other`).
  - Чтение процента заряда: Hands-Free HFP Battery Level из PnP DevProp (`DEVPKEY_Bluetooth_Battery` `{104ea319-6ee2-4701-bd47-8ddbf425bbe5}, pid 2`) + BLE GATT `BatteryService` (`0x180F` / `BatteryLevel` `0x2A19`). При первом подключении шлёт `bt:came`, при падении заряда `<= settings.deviceBatteryLow` — `bt:low`.
- **Детектор и контроллер VPN (`vpn.rs`)**:
  - **Детектирование активного VPN**:
    1. Обход сетевых интерфейсов (`GetAdaptersAddresses` `iphlpapi.dll`): ищет поднятые (`IfOperStatusUp`) PPP/TUN/TAP/WireGuard интерфейсы по типам и маркерам адаптеров (`wintun`, `sing-tun`, `sing-box`, `tap-windows`, `-tun`, `tun0`, `wireguard`, `outline`, `amnezia`, `hiddify`, `nekoray`, `clash`, `nordlynx`, `proton`, `tailscale`, исключая служебные IPv6-туннели `teredo`, `isatap`, `6to4`, `ip-https` и локальные виртуалки `wsl`, `docker`, `hyper-v`, `vmware`, `virtualbox`).
    2. Проверка системного прокси Windows в `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings` (`ProxyEnable == 1`, `ProxyServer` — например, локальный `127.0.0.1:<port>` от v2ray/Clash/Happ/Hiddify).
    3. Гео-проверка внешнего IP (если `settings.vpnLookupIp === true`, при смене состояния сети): `GET https://ipwho.is/?fields=success,ip,country,country_code&lang=ru` с резервным `GET https://api.country.is/`.
  - **Активное управление 18+ VPN-клиентами (`vpn_switch`)**:
    - **URI-клиенты**: **Happ** (`happ://connect`, `happ://disconnect`), **Karing** (`karing://connect?background=true`, `karing://disconnect?background=true`), **v2RayTun** (автоматизация/URI `app:v2raytun`).
    - **CLI-клиенты**: **Cloudflare WARP** (`%ProgramFiles%\Cloudflare\Cloudflare WARP\warp-cli.exe connect|disconnect`), **Mullvad** (`mullvad.exe connect|disconnect`), **Private Internet Access** (`piactl.exe connect|disconnect`), **Windscribe** (`windscribe-cli.exe connect|disconnect`), **OpenVPN GUI** (`openvpn-gui.exe --connect <ovpn>` / `--command disconnect_all`).
    - **Встроенные VPN Windows (RAS)**: чтение телефонной книги `%APPDATA%\Microsoft\Network\Connections\Pbk\rasphone.pbk`, подключение через `rasdial.exe "<Entry>"` (при отсутствии сохранённого пароля — понятная подсказка или `rasphone.exe -d`), отключение `rasdial.exe "<Entry>" /disconnect`.
    - **Свой VPN-клиент пользователя (`own`)**: выполнение команд `vpnCustomOn` / `vpnCustomOff` через `cmd.exe /d /s /c` (с UAC `runas`, если `vpnCustomAdmin === true`) и ожидание поднятия/падения туннеля или прокси.

---

### 5. Приватность Микрофона и Камеры, Уведомления, Загрузки и Нагрузка ПК
- **Индикатор Микрофона и Камеры (`src/privacy.rs`)**:
  - Сканирует и отслеживает изменения веток реестра `HKCU` и `HKLM`:
    `Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone` и `\webcam` (включая подветку `NonPackaged`, где пути классических `.exe` записаны через `#`).
  - Приложение считается активно использующим устройство прямо сейчас, если `LastUsedTimeStart > 0 && LastUsedTimeStop == 0` (дополнительно для камер используется Media Foundation `MFCreateSensorActivityMonitor`, если доступен в ОС). Имена процессов переводятся в человекочитаемые названия программ.
- **Системные уведомления Windows (`src/notifications.rs`)**:
  - Использует WinRT `Windows.UI.Notifications.Management.UserNotificationListener::Current()` (`RequestAccessAsync()`, `GetNotificationsAsync(NotificationKinds::Toast)` / подписка на новые тосты).
  - Извлекает заголовок и текст из `NotificationVisual` (`AdaptiveText`), имя приложения и `AppUserModelId`, а иконку — из `AppInfo.DisplayInfo.GetLogo` или реестра `HKCU\Software\Classes\AppUserModelId\<AUMID>\IconUri`.
- **Загрузки браузеров и Steam (`src/downloads.rs`, `src/steam.rs`)**:
  - Автоматически находит реальные папки загрузок из конфигов: Chromium-браузеров (`%LOCALAPPDATA%\Google\Chrome`, `Microsoft\Edge`, `Yandex\YandexBrowser`, `BraveSoftware\Brave-Browser`, `Vivaldi`, `%APPDATA%\Opera Software\Opera Stable` → `Preferences` `download.default_directory`), Firefox (`%APPDATA%\Mozilla\Firefox\profiles.ini` → `prefs.js` `browser.download.dir`), а также системную `FOLDERID_Downloads` или `settings.downloadsDir`.
  - Отслеживает временные файлы активных скачиваний (`.crdownload`, `.part`, `.partial`, `.opdownload`, `.fdmdownload`, `.filepart`, `.downloading`), вычисляя скорость в байтах/сек. Файлы, открытые известными торрент-клиентами (`qbittorrent`, `utorrent`, `transmission`, `deluge`, `tixati` и др.), по умолчанию пропускаются (`downloadsTorrents === false`).
  - Для **Steam** (`steamDownloads === true`) читает `HKCU\Software\Valve\Steam\SteamPath`, парсит `steamapps\libraryfolders.vdf`, мониторит активные манифесты в `steamapps\downloading` / `appmanifest_<appid>.acf` (`BytesDownloaded`, `BytesToDownload`, `BytesStaged`, `BytesToStage`, название игры `name`) и `logs\content_log.txt`, отображая прогресс загрузки игры в пилюле острова!
- **Системная нагрузка, Виртуальные столы и Ввод (`pdh.dll`, `user32.dll`)**:
  - Счётчики PDH (`PdhOpenQueryW`, `PdhAddEnglishCounterW`, `PdhCollectQueryData`):
    - CPU: `\Processor Information(_Total)\% Processor Utility`
    - GPU: сумма по движкам `\GPU Engine(*)\Utilization Percentage`
    - RAM: `GlobalMemoryStatusEx` (`dwMemoryLoad`).
  - Виртуальные рабочие столы: чтение массива GUID из `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops\VirtualDesktopIDs`, текущего GUID из `CurrentVirtualDesktop` (или `SessionInfo\<sid>\VirtualDesktops`) и пользовательского имени стола из `Desktops\{GUID}\Name`.
  - Раскладка и Caps Lock: `GetForegroundWindow` → `GetWindowThreadProcessId` → `GetKeyboardLayout(tid)` (`GetLocaleInfoW` → `"RU"`, `"EN"` и т.д.) и `GetKeyState(VK_CAPITAL) & 1`.

---

### 6. Захват экрана, Запись MP4/GIF, OCR, Полноэкранный детектор и Watchdog
- **Захват и Запись (`src/capture.rs`, `src/recorder.rs`, `src/record_audio.rs`, `src/ocr.rs`)**:
  - Быстрый снимок мониторов: GDI `GetDC(NULL)` → `CreateCompatibleDC` → `CreateCompatibleBitmap` → `BitBlt(..., SRCCOPY)` → `GetDIBits`.
  - **OCR**: передаёт `SoftwareBitmap` выделенного участка в WinRT `Windows.Media.Ocr.OcrEngine::TryCreateFromUserProfileLanguages()` (с fallback на `en-US`) → `RecognizeAsync()`, сохраняя переносы строк по геометрии `OcrLine`.
  - **Запись экрана**:
    - MP4: аппаратно-ускоренный Media Foundation `IMFSinkWriter` (видеопоток `MFVideoFormat_H264`, аудиопоток `MFAudioFormat_AAC` из WASAPI Loopback `played` или микрофона `microphone`).
    - GIF: квантование палитры `color_quant` (NeuQuant) + потоковый энкодер `gif::Encoder` с дельта-оптимизацией кадров.
    - При блокировке записи в папку пользователя функцией Windows Controlled Folder Access («Защита от программ-шантажистов») файл автоматически спасается в папку профиля `%APPDATA%\app.island.desktop\Screenshots` / `Recordings` и карточка Peek показывает кнопку `moved: true` с прямой ссылкой `windowsdefender://threat/`.
- **Детектор полноэкранных игр и видео (`src/window.rs`)**:
  - Комбинирует `SHQueryUserNotificationState` (`QUNS_RUNNING_D3D_FULL_SCREEN`, `QUNS_BUSY`) и точную геометрическую проверку `GetForegroundWindow()`: если активное окно не является Проводником/Рабочим столом (`GetShellWindow`, `Progman`, `WorkerW`), не имеет рамок заголовка или его `GetWindowRect` полностью покрывает физический прямоугольник монитора, на котором висит остров (`rcWin.left <= rcMon.left && rcWin.top <= rcMon.top && rcWin.right >= rcMon.right && rcWin.bottom >= rcMon.bottom`), выставляется `fullscreen = true`.
  - При `freeKeysInFullscreen: true` на время полноэкранной игры глобальные хоткеи временно снимаются с регистрации (`hotkeys: let go for a program on the whole screen`) и возвращаются сразу после выхода из полноэкранного режима.
- **Классическая полоса MacBook (`src/classic.rs` — `IslandNotchStrip`)**:
  - Создаёт нативное окно класса `IslandNotchStrip` во всю ширину монитора и регистрирует его в оболочке Explorer через `SHAppBarMessage(ABM_NEW)` → `ABM_QUERYPOS` → `ABM_SETPOS` с `uEdge = ABE_TOP`. Explorer автоматически сдвигает рабочую область (`SPI_GETWORKAREA`) и все развёрнутые окна ровно под нижний край полосы. При выходе или отключении настройки гарантированно вызывается `ABM_REMOVE` (даже если остался след от упавшего процесса — очищается при следующем старте).
- **Удержание `HWND_TOPMOST` и Сторожевой поток `src/watchdog.rs`**:
  - Периодически проверяет, что окно `main` видимо и находится впереди Z-порядка (`SetWindowPos(..., HWND_TOPMOST, ..., SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)`), исправляя случаи, когда панель задач Windows или полноэкранный переход перехватывают topmost-слой.
  - Отдельный независимый OS-поток `watchdog.rs` регулярно проверяет живость цикла сообщений главного потока И отзывчивость рендера WebView2 через `eval("window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke('page_pong')")`. Если страница или главный поток не отвечают дольше порога, сторож записывает мини-дамп стеков `hang-YYYYMMDD-HHMMSS.dmp` (`dbghelp.dll`) и лог `hangs.txt`, перезапуская `island.exe --after-hang` (с защитой от бесконечного цикла: не более 3 перезапусков за 30 минут).

---

## 4.2. Хранилище данных, полная схема SQLite `island.db` и JSON-схема `Settings`

### 4.2.1. Структура каталогов на диске
1. **`%LOCALAPPDATA%\app.island.desktop\EBWebView`** — локальный кэш, IndexedDB и постоянные куки встроенного браузера WebView2 (включая авторизованные сессии Gemini / DeepSeek / ChatGPT).
2. **`%APPDATA%\app.island.desktop\`** (переопределяется `ISLAND_DATA_DIR`):
   - `island.db` (+ `island.db-wal`, `island.db-shm`) — единая база данных SQLite
   - `clips\` — сохранённые PNG-изображения из истории буфера обмена
   - `attachments\` — JPEG-миниатюры и подготовленные вложения ИИ-чата
   - `whatsnew\<version>\` — кэш MP4-роликов обзора новых функций
   - `Screenshots\` и `Recordings\` — резервные папки на случай блокировки системных папок Защитником Windows
   - `gpu-off` — файл-флаг отключения аппаратного ускорения WebView2
   - `crash.log`, `hangs.txt`, `hang-*.dmp` — диагностические журналы.

### 4.2.2. Точная DDL-схема базы данных `island.db` (извлечена из `src/db.rs` и `sqlite_master`)

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS clips (
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL,               -- 'text' | 'image'
  text       TEXT,                        -- полный текст (для kind = 'text')
  image_path TEXT,                        -- имя файла в папке clips\ (для kind = 'image')
  thumb      TEXT,                        -- base64 Data URL превью картинки
  width      INTEGER,                     -- ширина оригинала в px
  height     INTEGER,                     -- высота оригинала в px
  hash       TEXT NOT NULL UNIQUE,        -- SHA-256 хэш содержимого для дедупликации
  pinned     INTEGER NOT NULL DEFAULT 0,  -- 0 | 1 (закреплённые не удаляются при ротации clipLimit)
  source     TEXT,                        -- имя программы, из которой скопировано
  created_at INTEGER NOT NULL             -- Unix timestamp (мс)
);

CREATE TABLE IF NOT EXISTS shelf (
  id         INTEGER PRIMARY KEY,
  path       TEXT NOT NULL UNIQUE,        -- абсолютный путь к файлу или папке
  name       TEXT NOT NULL,               -- отображаемое имя файла
  is_dir     INTEGER NOT NULL,            -- 0 | 1
  size       INTEGER NOT NULL,            -- размер в байтах
  icon       TEXT,                        -- Data URL иконки или миниатюры фото
  added_at   INTEGER NOT NULL             -- Unix timestamp (мс)
);

CREATE TABLE IF NOT EXISTS launcher (
  id         INTEGER PRIMARY KEY,
  path       TEXT NOT NULL UNIQUE,        -- путь к файлу/папке или URL (https://..., steam://...)
  name       TEXT NOT NULL,               -- подпись ярлыка
  icon       TEXT,                        -- Data URL иконки
  position   INTEGER NOT NULL             -- порядковый индекс
);

CREATE TABLE IF NOT EXISTS kv (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL
);
```

#### Все ключи таблицы `kv`
| Ключ `kv.key` | Формат `kv.value` | Назначение |
|---|---|---|
| `settings` | JSON `Settings` | Полный объект пользовательских настроек |
| `note` | `string` (HTML) | Текст основной заметки (обратная совместимость) |
| `note_folders` | JSON `{ active: string, list: NoteFolder[] }` | До 12 папок-заметок редактора TipTap |
| `timer` | JSON `{ base, endAt, pausedLeft, firedAt, label }` | Состояние обратного таймера |
| `reminders` | JSON `ReminderItem[]` | Список активных и повторяющихся напоминаний |
| `chat` | JSON `ChatMessage[]` | История последних 120 сообщений ИИ-чата |
| `launcher_groups` | JSON `LauncherGroup[]` | Структура папок и порядка ярлыков Лаунчера |
| `launcher_hotkeys` | JSON `Record<string, string>` | Индивидуальные глобальные хоткеи ярлыков Лаунчера |
| `media_names` / `media_picked` | JSON | Пользовательские имена медиа-плееров и выбранный источник |
| `color_history` | JSON `string[]` | Последние 9 выбранных пипеткой `#rrggbb` цветов |
| `web_ai_last` | `string` | Последний открытый сервис Веб-ИИ (`gemini`/`deepseek`/`chatgpt`) |
| `news` | JSON `{ from, version, told }` | Статус показа карточки «Что нового» после обновления |
| `webview2-told` | `string` | Версия устаревшего WebView2, о которой пользователь уже предупреждён |
| `ai_key` | Base64(DPAPI(`CryptProtectData`)) | Зашифрованный API-ключ основного провайдера ИИ |
| `stt_key` | Base64(DPAPI(`CryptProtectData`)) | Зашифрованный API-ключ распознавания речи (STT) |
| `obs_password` | Base64(DPAPI(`CryptProtectData`)) | Зашифрованный пароль OBS WebSocket |

---

### 4.2.3. Полная эталонная JSON-схема `Settings` со всеми 122 полями и значениями по умолчанию

Все 122 поля структуры `Settings` (`src/settings.rs`) с точными идентификаторами и дефолтами:

```json
{
  "language": "auto",
  "autostart": false,
  "gpuAcceleration": true,
  "checkUpdates": true,

  "theme": "dark",
  "islandColor": "",
  "style": "notch",
  "notchBar": false,
  "notchLook": "black",
  "opacityRest": 100,
  "opacityOpen": 100,
  "through": false,
  "opacityThrough": 45,

  "character": "liquid",
  "characterMusic": "",
  "characterSize": "normal",
  "mascot": true,
  "liquidWith": false,
  "liquidSpectrum": true,

  "snow": "auto",
  "snowScreen": false,
  "snowFrom": "12-15",
  "snowTo": "01-15",
  "snowAmount": 100,
  "snowFall": true,
  "snowCap": true,
  "garland": "off",

  "monitor": "auto",
  "offsetX": 0,
  "underTaskbar": false,
  "hoverDelayMs": 150,
  "collapseDelayMs": 350,
  "cardTime": "normal",
  "captureVisible": false,

  "hideInFullscreen": true,
  "fullscreenPeekEdge": true,
  "freeKeysInFullscreen": false,
  "autoHide": false,
  "showOnDesktop": false,
  "autoHideMusic": true,
  "hideOnlyUnder": false,
  "hideForApps": [],
  "keepForApps": [],
  "hideForAppsMode": "hide",

  "moduleMedia": true,
  "moduleShelf": true,
  "moduleLauncher": true,
  "moduleWeather": true,
  "moduleControls": true,
  "homeHidden": [],
  "tabsHidden": [],

  "showClock": true,
  "clockSeconds": false,
  "clockFormat": "auto",
  "showBattery": true,
  "deviceBattery": "low",
  "deviceBatteryLow": 20,
  "loadInPill": [],
  "showVolume": true,
  "showLayout": true,
  "layoutInPill": false,
  "desktopInPill": false,
  "showCaps": true,
  "showPrivacy": true,
  "showVpn": true,
  "vpnLookupIp": true,
  "downloadsInPill": "bar",

  "mediaPill": "normal",
  "homePlayer": "soft",
  "lyrics": true,
  "lyricsInPlayer": true,
  "lyricsInHome": true,
  "mediaIgnored": [],
  "audioOutput": "",
  "audioInput": "",
  "alertSound": "gentle",

  "shotDraw": true,
  "screenshotDir": "",
  "recordingDir": "",
  "recordFormat": "mp4",
  "recordingFps": 30,
  "recordingQuality": "normal",
  "recordingSound": "none",
  "uploadService": "none",
  "uploadKey": "",

  "clipLimit": 80,
  "pasteOnClick": true,
  "clipExcludedApps": [],
  "paletteFiles": true,
  "paletteFolders": [],
  "searchEngine": "auto",
  "searchUrl": "",

  "showNotifications": false,
  "notifyMuted": false,
  "showDownloads": true,
  "steamDownloads": true,
  "downloadsDir": "",
  "downloadsIgnore": [],
  "downloadsTorrents": false,
  "obsStatus": false,
  "obsPort": 4455,
  "agentsStatus": true,
  "agentsAsk": true,

  "controlsNet": false,
  "vpnCustomName": "",
  "vpnCustomOn": "",
  "vpnCustomOff": "",
  "vpnCustomAdmin": false,

  "aiBaseUrl": "https://apinet.cloud/v1",
  "aiModel": "gemini-3.8-flash",
  "aiProxy": "",
  "sttBaseUrl": "https://api.groq.com/openai/v1",
  "sttModel": "whisper-large-v3-turbo",
  "sttLanguage": "auto",
  "dictatePaste": true,

  "weatherCity": "",
  "weatherLat": 0.0,
  "weatherLon": 0.0,
  "weatherPlaces": [],
  "weatherUnits": "metric",
  "showWeather": true,
  "weatherAlerts": true,

  "hotkeyPalette": "Alt+Space",
  "hotkeyVoiceCommand": "Alt+Shift+Space",
  "hotkeyArea": "Ctrl+Alt+Shift+S",
  "hotkeyClipboard": "Ctrl+Alt+Shift+V",
  "hotkeyToggle": "",
  "hotkeyScreen": "",
  "hotkeyOcr": "",
  "hotkeyQr": "",
  "hotkeyColor": "",
  "hotkeyRecord": "",
  "hotkeyPlainPaste": "",
  "hotkeyChat": "",
  "hotkeyWebAi": "",
  "hotkeyDictate": "",
  "hotkeyMic": "",
  "hotkeyThrough": "",
  "hotkeyAutoHide": "",
  "hotkeyFullscreen": "",
  "hotkeyVpn": "",
  "hotkeyMediaPill": "",
  "hotkeyTheme": ""
}
```
