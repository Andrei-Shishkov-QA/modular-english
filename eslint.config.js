import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// API браузера и источники непредсказуемости — только через сервисы (ADR-0005).
const browserApis = [
  'indexedDB',
  'localStorage',
  'sessionStorage',
  'speechSynthesis',
  'SpeechSynthesisUtterance',
  'SpeechRecognition',
  'webkitSpeechRecognition',
  'fetch',
  'navigator',
  'performance',
].map((name) => ({ name, message: 'API браузера — только через сервисы (ADR-0005).' }));

const nondeterminism = [
  {
    object: 'Math',
    property: 'random',
    message: 'Случайность — только через сервис Random (ADR-0005).',
  },
  { object: 'Date', property: 'now', message: 'Время — только через сервис Clock (ADR-0005).' },
];

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dev-dist',
      'coverage',
      'playwright-report',
      'test-results',
      'tests/fixtures',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../../*'],
              message:
                'Через границы слоёв — только алиасы: @core/api, @ports/…, @ui/…, @shared/… (ADR-0002).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/services/web/**', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error', ...browserApis],
      'no-restricted-properties': ['error', ...nondeterminism],
    },
  },
  {
    // Одноразовая диагностика спайка: разрешено читать окружение напрямую.
    files: ['src/app/spike/environment.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
);
