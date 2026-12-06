# ADR-0005. Интерфейсы сервисов

- Статус: Принято
- Дата: 2026-12-06
- Связано: C-05, C-14, C-28, C-46, C-59, C-72, C-73, A-01, A-06; правило 6; ADR-0002, ADR-0008

## Контекст

Всё, что зависит от устройства, должно быть за интерфейсами с первого дня (C-59): при переходе в нативную оболочку меняются реализации, а ядро и модули — нет. Те же интерфейсы позволяют тестировать без браузера: подставляются поддельные реализации. Кроме устройств, есть два источника «непредсказуемости», которые мешают тестам: время и случайность. Их тоже прячем за интерфейсами.

## Решение

Интерфейсы — в `services/ports/`, реализации — в `services/web/`, `services/fake/`, потом `services/native/`. Какие реализации подключить, решает только `app/platform.ts`.

| Сервис | Обязателен | web (сейчас) | fake (тесты) | native (потом) |
|---|---|---|---|---|
| Storage | да | IndexedDB через idb | в памяти / fake-indexeddb | SQLite-плагин Capacitor |
| Clock | да | `Date.now`, `performance.now`, таймеры | управляемое время: `advance(ms)` | как web |
| Random | да | генератор с зерном (mulberry32) | тот же с фиксированным зерном | как web |
| Files | да (бэкап) | скачивание файла / выбор файла | в памяти | Filesystem + Share |
| Speech (TTS) | нет | `speechSynthesis` | записывает, что «сказано» | нативный TTS-плагин |
| Recognition (STT) | нет | **заглушка: недоступно** (до спайка C-28) | выдаёт заданные варианты | нативный STT-плагин |
| Auth | да | локальный профиль на устройстве (ADR-0008) | фиксированный пользователь | аккаунт на сервере |

### Интерфейсы (сокращённо)

> Полные интерфейсы — в `src/services/ports/`; уточнения шага 3 (Storage.open с миграциями, `isPersisted`, `destroy`, результат `Files.saveText`, `Auth.adoptProfile`) — ADR-0010.

```ts
interface Storage {
  get<T>(store: StoreName, key: Key): Promise<T | undefined>;
  query<T>(store: StoreName, index: IndexName, range: KeyRange, opts?: { limit?: number; reverse?: boolean }): Promise<T[]>;
  transaction<R>(stores: StoreName[], mode: 'readonly' | 'readwrite', fn: (tx: Tx) => Promise<R>): Promise<R>;
  exportAll(userId: string): Promise<Snapshot>;      // для бэкапа
  replaceAll(userId: string, s: Snapshot): Promise<void>;
  requestPersistence(): Promise<boolean>;            // просьба не стирать данные (C-73)
  estimate(): Promise<{ usedBytes: number; quotaBytes: number } | null>;
}

interface Clock {
  now(): number;                                     // мс с 1970, для дат
  monotonic(): number;                               // мс, только для замеров (время до ответа)
  after(ms: number, cb: () => void): () => void;     // таймер; возвращает отмену
}

interface Random {
  readonly seed: number;
  next(): number;                                    // [0, 1)
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  fork(label: string): Random;                       // независимый поток с производным зерном
}

interface Files {
  saveText(name: string, text: string, mime: string): Promise<void>;
  pickText(accept: string[]): Promise<{ name: string; text: string } | null>;
}

interface Speech {
  isAvailable(): boolean;
  voices(lang: string): Promise<Voice[]>;            // Voice: id, name, lang, offline
  speak(text: string, opts: { lang: string; voiceId?: string; rate?: number }): Promise<void>;
  cancel(): void;
}

interface Recognition {
  isAvailable(): boolean;
  listen(opts: { lang: string; maxAlternatives: number }): Promise<{ alternatives: { text: string; confidence: number }[] }>;
  stop(): void;
}

interface Auth {
  currentUser(): User;                               // { id, displayName, kind: 'local' | 'account' }
  listProfiles(): Promise<User[]>;
  switchProfile(id: string): Promise<void>;
  // signUp / signIn / linkAccount — появятся в ADR про сервер (ADR-0008)
}
```

### Почему отдельные Clock и Random

- **Clock**: тест «занятие останавливается на 10-й минуте» выполняется мгновенно — время двигается вручную. `monotonic()` даёт честное время до ответа, даже если на устройстве переведут часы.
- **Random с зерном** (C-72): одно и то же зерно — одна и та же последовательность фраз. Зерно сохраняется в сессии, поэтому любое занятие с ошибкой можно воспроизвести точно. А свойство «за занятие ни одна фраза не повторилась» (C-41) проверяется тестами на тысячах зёрен.

### Особенности реализаций, известные заранее

- **Speech, web**: набор голосов разный на каждом устройстве. В Edge на Windows лучшие голоса Microsoft («Natural», «Online») работают только с интернетом; у голоса есть признак `localService` — офлайн-голоса выбираются по нему. На iOS все браузеры, включая Edge, используют движок Safari — голоса одинаковые. Выбор голоса — настройка устройства. Всё проверяется спайком на шаге 2. **Уточнено ADR-0009:** голос выбирает приложение по списку хороших голосов, с откатом на офлайн-голос.
- **Storage, web**: браузер может стереть данные сайта при нехватке места, а Safari — сайта, который долго не открывали. Поэтому `requestPersistence()` при первом запуске (C-73), заметное напоминание о бэкапе и бэкап-файл (правило 5). На iPhone приложение, добавленное на экран «Домой», хранит данные надёжнее, чем вкладка браузера.
- **Files, web**: на iPhone «скачать файл» открывает системное меню сохранения/«Поделиться» — это нормально, проверяется вручную.
- **Recognition**: в MVP заглушка `isAvailable() = false`. Распознавание прячет грамматические ошибки (C-46), поэтому в MVP — самопроверка ✓/✗.

### Как подменяются

- **Тесты**: ядро и модули получают сервисы через параметры (`createCore(services)`, `ctx.services`), тест передаёт `fake`-реализации.
- **Нативная обёртка**: `app/platform.ts` определяет платформу (браузер или Capacitor) и подключает `native/`-реализации; остальной код не меняется.
- Каждая реализация проходит **один и тот же набор контрактных тестов** интерфейса (например, `storage.contract.test.ts` запускается и для fake, и для web на fake-indexeddb, позже для native).

## Последствия

- Ни один файл вне `services/web` и `services/native` не трогает API браузера напрямую; это проверяет линтер (запрет глобалов `indexedDB`, `speechSynthesis`, `localStorage` вне этих папок).
- Добавить новый сервис (например, нейросеть через свой ключ, C-34) = интерфейс + реализации + строка в `platform.ts`; он сразу необязательный (правило 6).
