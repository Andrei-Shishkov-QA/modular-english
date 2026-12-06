import type { AttemptInput } from './journal';

/** Типичная попытка для тестов ядра и модулей. */
export function attemptInput(over: Partial<AttemptInput> = {}): AttemptInput {
  return {
    moduleId: 'constructions',
    mechanicId: 'slot',
    level: 2,
    itemRef: 'constructions:cx.want-to.base',
    lexiconRefs: [],
    modifiers: ['neg'],
    expected: "I don't want to check the logs",
    promptKey: 'i do not want to check the logs',
    answer: "I don't want to check the logs",
    result: 'correct',
    checkedBy: 'auto',
    responseMs: 2000,
    shownAt: 0,
    ...over,
  };
}
