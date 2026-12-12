import type { QuizQuestion, SessionConfig } from '../types/quiz';

export function getQuestionTimerSeconds(
  question: QuizQuestion | undefined,
  config: Pick<SessionConfig, 'timerSeconds' | 'useQuestionTimers'>,
): number | null {
  if (
    config.useQuestionTimers &&
    question &&
    typeof question.timerSeconds === 'number' &&
    Number.isFinite(question.timerSeconds) &&
    question.timerSeconds > 0
  ) {
    return Math.floor(question.timerSeconds);
  }

  if (
    typeof config.timerSeconds === 'number' &&
    Number.isFinite(config.timerSeconds) &&
    config.timerSeconds > 0
  ) {
    return Math.floor(config.timerSeconds);
  }

  return null;
}
