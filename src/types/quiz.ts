export interface QuizOption {
  id: string;
  text: string;
  correct: boolean;
}

export interface QuizQuestion {
  id: string;
  sectionId: string;
  sectionName: string;
  question: string;
  options: QuizOption[];
  explanation?: string;
  timerSeconds?: number;
}

export interface QuizSection {
  id: string;
  name: string;
  questions: QuizQuestion[];
}

export interface QuizSet {
  id: string;
  title: string;
  sections: QuizSection[];
  isMultiSection: boolean;
  totalQuestions: number;
  defaultTimerSeconds?: number;
  createdAt: number;
}

export interface SessionConfig {
  selectedSectionIds: string[];
  hideRemainingOptions: boolean;
  timerSeconds: number | null;
  useQuestionTimers: boolean;
  questionLimit: number | null;
}

export interface QuestionResult {
  question: QuizQuestion;
  optionsOrder: QuizOption[];
  lockedIndex: number;
  seenIndex?: number;
  correctIndex: number;
  isCorrect: boolean;
  skippedCorrect: boolean;
  timedOut: boolean;
  flagged: boolean;
  durationMs: number;
}

export interface QuizProgressSnapshot {
  questionIndex: number;
  optionIndex: number;
  phase: 'answering' | 'review';
  results: QuestionResult[];
  currentReview: QuestionResult | null;
  remainingMs: number | null;
  questionElapsedMs: number;
}

export interface SavedSessionState extends QuizProgressSnapshot {
  quizId: string;
  quizTitle: string;
  isMultiSection: boolean;
  config: SessionConfig;
  questions: QuizQuestion[];
  lastFirstQuestionId: string | null;
  savedAt: number;
}

export interface QuizScoreRecord {
  accuracy: number;
  completedAt: number;
}
