# Изменения

Формат — [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версии — [SemVer](https://semver.org/lang/ru/) (`0.x.y` до v1.0, правило 8).

## [0.0.1] — 2026-12-06

Шаг 2 дорожной карты: скелет приложения. Функций обучения пока нет.

### Добавлено

- Проект на стеке ADR-0001: Node 24, TypeScript 6.0, Vite 8, Preact 11 + @preact/signals, vite-plugin-pwa.
- Слои и алиасы из ADR-0002 (`@core`, `@ports`, `@services`, `@modules`, `@ui`, `@shared`, `@app`) с минимальными заглушками.
- Проверки: типы, ESLint (в том числе запрет API браузера, `Math.random` и `Date.now` вне сервисов), Prettier, лимит 300 строк (`scripts/check-lines.ts`), слои (dependency-cruiser, правила покрыты тестом), контент (`scripts/validate-content.ts`), `npm run check`.
- CI на каждый PR и push в `main`; публикация на GitHub Pages по тегу `vX.Y.Z`.
- Пустой PWA: экран с названием и версией, работа офлайн после первого открытия, установка на экран «Домой» (iPhone) и как приложение (Edge).
- Сервис озвучки: интерфейс `Speech`, реализации для браузера и для тестов, общий контрактный тест.
- Скрытая страница спайка озвучки `#/spike/tts` (C-28, C-77).
- E2E: главный экран, манифест, офлайн, страница спайка — на Chromium и WebKit (профиль iPhone 14 Pro Max).
- Документы: ручной чек-лист релиза, спайк TTS, снимок бэклога в CSV.

[0.0.1]: https://github.com/Andrei-Shishkov-QA/modular-english/releases/tag/v0.0.1
