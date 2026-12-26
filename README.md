[README.md](https://github.com/user-attachments/files/36874589/README.md)


https://github.com/user-attachments/assets/7f2f030e-e4c9-468c-94dd-f72aa2c19a4b


Northline

<p align="center">
  <a href="https://github.com/fozov/Northline/releases/latest">
    <img src="https://img.shields.io/github/v/release/fozov/Northline?label=Download&color=f59e0b&style=for-the-badge" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Tauri%20v2-Rust%20%2B%20React%2019-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge" alt="MIT License" />
</p>

<p align="center">
  <strong>Быстрый, плавный и полностью открытый динамический остров для Windows 10/11</strong><br />
  <em>Независимый open-source проект на Rust + Tauri v2 + React 19 + Tailwind CSS v4 + Motion — без подписок и ограничений.</em>
</p>

<p align="center">
  <a href="https://github.com/fozov/Northline/releases/latest"><strong>⬇️ Скачать Northline v2 (последний релиз)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/fozov/Northline/releases">Все релизы и изменения</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/fozov/Northline/issues">Сообщить о баге / Идеи</a>
</p>

https://github.com/user-attachments/assets/7f2f030e-e4c9-468c-94dd-f72aa2c19a4b

---

## ✨ Основные возможности Northline v2

### 🫧 Физика, материалы и полная кастомизация
- **Живой остров 60 fps+**: 90-узловая модель ферромагнитной жидкости, пружинные анимации, автоскрытие в полноэкранных играх, сквозной режим, масштабирование (`70%–150%`) и точная калибровка под любой DPI / `TextScaleFactor`.
- **Стили и материалы**: `Liquid Glass (iOS)`, `Морозный кристалл`, `Apple Intelligence`, `Переливной перламутр`, `Северное сияние`, `Неоновый закат`, `Жидкий хром`, `Классический OLED` + переливные канты и живой блик за курсором.
- **Профили и гибкий тюнинг**: быстрые пресеты (`OLED`, `Liquid Glass`, `Минимализм`, `Кибер`), свой акцентный цвет, выбор шрифта (`System` / `Rounded` / `Mono`), скорость анимаций, скругление углов, поиск по настройкам и локализация **RU / EN**.

### 👀 Живые персонажи и 55 праздников
- **Персонажи**: `Eyes` (две белые пилюли-глаза, следящие за курсором), светящаяся звезда **`Gemini`** с глазками, `Снеговичок`, `Пиксель`, `Искра`, `Бот`, `Котик`, `Капля`, `Каомодзи`, `Маятник Ньютона`, `Жидкий остров`.
- **Календарь праздников (РФ и США)**: 55 праздников с автоопределением по дате, фильтром региона (`Все` / `Россия` / `США`), предпросмотром и уникальными украшениями для каждого персонажа (**Новый год**, **Масленица** и др.).
- **Живые сугробы и гирлянда**: оптимизированная крыша снега `SnowCap` (копится и осыпается при раскрытии), снег по всему экрану, гирлянда в двух режимах (**снизу** и **вокруг всего острова**) и праздничные темы самих Настроек.

### ⏱ Таймер, Полка, «Лови!» и ИИ-чат
- **Таймер в стиле iPhone**: плавное оранжевое кольцо в свёрнутой пилюле, пресеты, быстрый ввод и режим **Pomodoro 25/5**.
- **Полка и «Лови!» (Wi-Fi обмен с телефоном)**: постоянные текстовые карточки (копирование по клику), встроенный лайтбокс фото с глянцевым отражением снизу и локальный сайт с **QR-кодом** для двустороннего обмена фото, видео, файлами и текстом (в обход VPN).
- **ИИ-чат**: история диалогов в SQLite, закрепление и переименование чатов, вложения, выделение области экрана и отдельное плавающее мини-окно по **`Ctrl+Shift+Space`**. Поддержка API (OpenRouter, Gemini, Groq, DeepSeek, OpenAI, Ollama, `cli:claude`, `cli:codex`).

### 🎧 Звук, медиа и управление ПК
- **Медиаплеер GSMTC**: Spotify, браузеры, Telegram, VLC — обложки, акцентный цвет и синхронные тексты песен **LRCLIB**.
- **Управление звуком**: поприложенческий микшер громкости, переключатель устройств вывода (динамики/наушники) и быстрый **mute микрофона**.
- **Инструменты и экран**: скриншоты, **OCR (`Windows.Media.Ocr`)**, **QR-сканер**, пипетка `11×11`, **запись области экрана в MP4/AVI или GIF**, буфер обмена с историей и закреплением, погода в пилюле, палитра команд (`Alt+Space`).
- **Центр управления ПК**: заряд Bluetooth-устройств, `VPN · XX` (страна по IP + запуск **Happ**), яркость мониторов (DDC/CI и WMI), «Не спать» (Keep Awake), «Поверх всех» (Always On Top), выключение экрана, очистка корзины, блок/сон/рестарт/выключение.

<p align="center">
  <img width="1280" height="480" alt="Northline Dynamic Island Showcase" src="https://github.com/user-attachments/assets/4f393023-df37-48f5-9977-6bccb12f33c0" />
</p>

---

## ⚠️ Экспериментальные функции (Beta)
- **Northline Mobile (Пульт управления с телефона)** — локальное PWA с экраном ПК, кликами, вводом текста, медиа и питанием (по умолчанию выключен, вход по 4-значному PIN через `X-Northline-Pin`, блокировка на 60 с после 5 неверных попыток).
- **Обратное управление Android через `scrcpy`** — работает при наличии `scrcpy.exe`, включённой USB-отладке и явном согласии владельца.
- **Веб-мост ИИ-чатов** (`Gemini`, `ChatGPT`, `Claude`, `DeepSeek`) — стабильность зависит от изменений на стороне самих веб-сервисов.
- **Заряд Bluetooth-устройств** — поддерживается не всеми адаптерами и гарнитурами Windows.

---

## 📦 Установка

### Готовый установщик (рекомендуется)
1. Перейдите в раздел **[Releases](https://github.com/fozov/Northline/releases/latest)**.
2. Скачайте актуальный **`Northline-Setup-*.exe`** и запустите установку.

### Сборка из исходников
Требуются: **Node.js 20+**, **Rust (MSVC)**, **Microsoft Edge WebView2**.

```bash
npm install
npx tauri build
```

Готовый установщик появится в `src-tauri/target/release/bundle/nsis/`.

---

## 📄 Лицензия
Распространяется под лицензией [MIT](LICENSE).

  - 
<img width="1280" height="480" alt="image" src="https://github.com/user-attachments/assets/4f393023-df37-48f5-9977-6bccb12f33c0" />
