import type {
  QuestionResult,
  QuizOption,
  QuizQuestion,
  QuizScoreRecord,
  QuizSet,
  SavedSessionState,
  SessionConfig,
} from '../types/quiz';
import { getQuestionTimerSeconds } from './timer';

const STORAGE_KEY = 'kuis_canvas_sets_v1';
const SCORES_STORAGE_KEY = 'kuis_canvas_scores_v1';
const SESSION_STORAGE_KEY = 'kuis_canvas_pending_session_v1';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidStoredQuizSet(item: unknown): item is QuizSet {
  if (!isPlainObject(item)) {
    return false;
  }
  const candidate = item as Partial<QuizSet>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.sections) &&
    candidate.sections.length > 0 &&
    typeof candidate.isMultiSection === 'boolean' &&
    typeof candidate.totalQuestions === 'number' &&
    candidate.totalQuestions > 0 &&
    typeof candidate.createdAt === 'number'
  );
}

export function loadQuizSets(): QuizSet[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidStoredQuizSet);
  } catch {
    return [];
  }
}

export function saveQuizSets(
  sets: QuizSet[],
): { ok: true } | { ok: false; error: string } {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sets));
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'Gagal menyimpan ke localStorage. Pastikan penyimpanan browser tersedia dan tidak penuh.',
    };
  }
}

export function loadQuizScores(): Record<string, QuizScoreRecord> {
  try {
    const raw = localStorage.getItem(SCORES_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return {};
    }

    const result: Record<string, QuizScoreRecord> = {};
    for (const [quizId, record] of Object.entries(parsed)) {
      if (
        isPlainObject(record) &&
        typeof record.accuracy === 'number' &&
        Number.isFinite(record.accuracy) &&
        typeof record.completedAt === 'number'
      ) {
        result[quizId] = {
          accuracy: Math.max(0, Math.min(100, Math.round(record.accuracy))),
          completedAt: record.completedAt,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveQuizScore(
  quizId: string,
  accuracy: number,
): Record<string, QuizScoreRecord> {
  const current = loadQuizScores();
  const next: Record<string, QuizScoreRecord> = {
    ...current,
    [quizId]: {
      accuracy: Math.max(0, Math.min(100, Math.round(accuracy))),
      completedAt: Date.now(),
    },
  };
  try {
    localStorage.setItem(SCORES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Abaikan kegagalan penyimpanan jejak skor agar tidak mengganggu alur utama.
  }
  return next;
}

export function deleteQuizScore(
  quizId: string,
): Record<string, QuizScoreRecord> {
  const current = loadQuizScores();
  if (!(quizId in current)) {
    return current;
  }
  const next = { ...current };
  delete next[quizId];
  try {
    localStorage.setItem(SCORES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Abaikan kegagalan penyimpanan.
  }
  return next;
}

function isValidOption(opt: unknown): opt is QuizOption {
  return (
    isPlainObject(opt) &&
    typeof opt.id === 'string' &&
    typeof opt.text === 'string' &&
    typeof opt.correct === 'boolean'
  );
}

function isValidQuestion(q: unknown): q is QuizQuestion {
  return (
    isPlainObject(q) &&
    typeof q.id === 'string' &&
    typeof q.sectionId === 'string' &&
    typeof q.sectionName === 'string' &&
    typeof q.question === 'string' &&
    Array.isArray(q.options) &&
    q.options.length >= 2 &&
    q.options.every(isValidOption)
  );
}

function normalizeStoredResult(raw: unknown): QuestionResult | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  if (
    !isValidQuestion(raw.question) ||
    !Array.isArray(raw.optionsOrder) ||
    !raw.optionsOrder.every(isValidOption) ||
    typeof raw.lockedIndex !== 'number' ||
    typeof raw.correctIndex !== 'number' ||
    typeof raw.isCorrect !== 'boolean' ||
    typeof raw.skippedCorrect !== 'boolean'
  ) {
    return null;
  }

  return {
    question: raw.question,
    optionsOrder: raw.optionsOrder,
    lockedIndex: raw.lockedIndex,
    seenIndex: typeof raw.seenIndex === 'number' ? raw.seenIndex : undefined,
    correctIndex: raw.correctIndex,
    isCorrect: raw.isCorrect,
    skippedCorrect: raw.skippedCorrect,
    timedOut: Boolean(raw.timedOut),
    flagged: Boolean(raw.flagged),
    durationMs:
      typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs)
        ? Math.max(0, raw.durationMs)
        : 0,
  };
}

function normalizeSessionConfig(raw: unknown): SessionConfig | null {
  if (!isPlainObject(raw) || !Array.isArray(raw.selectedSectionIds)) {
    return null;
  }
  const selectedSectionIds = raw.selectedSectionIds.filter(
    (id): id is string => typeof id === 'string',
  );
  const timerSeconds =
    typeof raw.timerSeconds === 'number' &&
    Number.isFinite(raw.timerSeconds) &&
    raw.timerSeconds > 0
      ? Math.floor(raw.timerSeconds)
      : null;
  const questionLimit =
    typeof raw.questionLimit === 'number' &&
    Number.isFinite(raw.questionLimit) &&
    raw.questionLimit > 0
      ? Math.floor(raw.questionLimit)
      : null;

  return {
    selectedSectionIds,
    hideRemainingOptions: Boolean(raw.hideRemainingOptions),
    timerSeconds,
    useQuestionTimers: Boolean(raw.useQuestionTimers),
    questionLimit,
  };
}

export function loadPendingSession(): SavedSessionState | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return null;
    }
    if (
      typeof parsed.quizId !== 'string' ||
      typeof parsed.quizTitle !== 'string' ||
      typeof parsed.isMultiSection !== 'boolean' ||
      !Array.isArray(parsed.questions) ||
      parsed.questions.length === 0 ||
      !parsed.questions.every(isValidQuestion) ||
      typeof parsed.questionIndex !== 'number' ||
      parsed.questionIndex < 0 ||
      parsed.questionIndex >= parsed.questions.length ||
      typeof parsed.optionIndex !== 'number' ||
      parsed.optionIndex < 0 ||
      (parsed.phase !== 'answering' && parsed.phase !== 'review') ||
      !Array.isArray(parsed.results)
    ) {
      return null;
    }

    const config = normalizeSessionConfig(parsed.config);
    if (!config) {
      return null;
    }

    const results: QuestionResult[] = [];
    for (const item of parsed.results) {
      const normalized = normalizeStoredResult(item);
      if (!normalized) {
        return null;
      }
      results.push(normalized);
    }

    let currentReview: QuestionResult | null = null;
    if (parsed.currentReview !== null && parsed.currentReview !== undefined) {
      currentReview = normalizeStoredResult(parsed.currentReview);
      if (!currentReview) {
        return null;
      }
    }

    if (parsed.phase === 'review' && !currentReview) {
      return null;
    }

    const currentQuestion = parsed.questions[parsed.questionIndex];
    const safeOptionIndex = Math.min(
      parsed.optionIndex,
      Math.max(0, currentQuestion.options.length - 1),
    );

    const currentQuestionTimer = getQuestionTimerSeconds(currentQuestion, config);
    const remainingMs =
      currentQuestionTimer !== null
        ? typeof parsed.remainingMs === 'number' &&
          Number.isFinite(parsed.remainingMs)
          ? Math.max(0, parsed.remainingMs)
          : currentQuestionTimer * 1000
        : null;

    const questionElapsedMs =
      typeof parsed.questionElapsedMs === 'number' &&
      Number.isFinite(parsed.questionElapsedMs)
        ? Math.max(0, parsed.questionElapsedMs)
        : 0;

    return {
      quizId: parsed.quizId,
      quizTitle: parsed.quizTitle,
      isMultiSection: parsed.isMultiSection,
      config,
      questions: parsed.questions,
      questionIndex: parsed.questionIndex,
      optionIndex: safeOptionIndex,
      phase: parsed.phase,
      results,
      currentReview,
      remainingMs,
      questionElapsedMs,
      lastFirstQuestionId:
        typeof parsed.lastFirstQuestionId === 'string'
          ? parsed.lastFirstQuestionId
          : null,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function savePendingSession(state: SavedSessionState): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan bila localStorage penuh agar tidak mengganggu sesi berlangsung.
  }
}

export function clearPendingSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Abaikan kegagalan penghapusan.
  }
}
