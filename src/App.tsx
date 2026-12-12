import { useCallback, useState } from 'react';
import { CanvasView } from './components/CanvasView';
import { QuizView } from './components/QuizView';
import { ResultView } from './components/ResultView';
import { SetupView } from './components/SetupView';
import type {
  QuestionResult,
  QuizProgressSnapshot,
  QuizQuestion,
  QuizScoreRecord,
  QuizSet,
  SavedSessionState,
  SessionConfig,
} from './types/quiz';
import { prepareSessionQuestions } from './utils/shuffle';
import {
  clearPendingSession,
  deleteQuizScore,
  loadPendingSession,
  loadQuizScores,
  loadQuizSets,
  savePendingSession,
  saveQuizScore,
  saveQuizSets,
} from './utils/storage';
import { getQuestionTimerSeconds } from './utils/timer';

type AppView = 'canvas' | 'setup' | 'quiz' | 'result';

function loadValidatedPendingSession(
  quizzes: readonly QuizSet[],
): SavedSessionState | null {
  const saved = loadPendingSession();
  if (!saved) {
    return null;
  }
  const exists = quizzes.some((q) => q.id === saved.quizId);
  if (!exists) {
    clearPendingSession();
    return null;
  }
  return saved;
}

export function App() {
  const [quizzes, setQuizzes] = useState<QuizSet[]>(() => loadQuizSets());
  const [scores, setScores] = useState<Record<string, QuizScoreRecord>>(() =>
    loadQuizScores(),
  );
  const [pendingSession, setPendingSession] = useState<SavedSessionState | null>(
    () => loadValidatedPendingSession(loadQuizSets()),
  );
  const [storageError, setStorageError] = useState<string | null>(null);
  const [view, setView] = useState<AppView>('canvas');
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [sessionConfig, setSessionConfig] = useState<SessionConfig>({
    selectedSectionIds: [],
    hideRemainingOptions: false,
    timerSeconds: null,
    useQuestionTimers: false,
    questionLimit: null,
  });
  const [sessionQuestions, setSessionQuestions] = useState<QuizQuestion[]>([]);
  const [sessionResults, setSessionResults] = useState<QuestionResult[]>([]);
  const [initialQuizState, setInitialQuizState] = useState<
    QuizProgressSnapshot | undefined
  >(undefined);
  const [lastFirstQuestionId, setLastFirstQuestionId] = useState<string | null>(
    null,
  );
  const [sessionRunId, setSessionRunId] = useState(0);

  const activeQuiz = quizzes.find((q) => q.id === activeQuizId) ?? null;

  const persistQuizzes = (nextQuizzes: QuizSet[]) => {
    setQuizzes(nextQuizzes);
    const saveResult = saveQuizSets(nextQuizzes);
    if (!saveResult.ok) {
      setStorageError(saveResult.error);
    } else {
      setStorageError(null);
    }
  };

  const handleImportQuiz = (newQuiz: QuizSet) => {
    persistQuizzes([newQuiz, ...quizzes]);
    setActiveQuizId(newQuiz.id);
    setView('setup');
  };

  const handleOpenQuiz = (quizId: string) => {
    setActiveQuizId(quizId);
    setView('setup');
  };

  const handleDeleteQuiz = (quizId: string) => {
    const remaining = quizzes.filter((q) => q.id !== quizId);
    persistQuizzes(remaining);
    setScores(deleteQuizScore(quizId));

    if (pendingSession?.quizId === quizId) {
      clearPendingSession();
      setPendingSession(null);
    }

    if (activeQuizId === quizId) {
      setActiveQuizId(null);
      setView('canvas');
    }
  };

  const getConfiguredQuestions = (
    quiz: QuizSet,
    config: SessionConfig,
  ): QuizQuestion[] => {
    const selectedIds = new Set(config.selectedSectionIds);
    return quiz.sections
      .filter((section) => selectedIds.has(section.id))
      .flatMap((section) => section.questions);
  };

  const startPreparedSession = (
    quiz: QuizSet,
    config: SessionConfig,
    preparedQuestions: QuizQuestion[],
  ) => {
    if (preparedQuestions.length === 0) {
      return;
    }

    const firstId = preparedQuestions[0].id;
    const firstTimerSeconds = getQuestionTimerSeconds(
      preparedQuestions[0],
      config,
    );
    const initialRemaining =
      firstTimerSeconds !== null ? firstTimerSeconds * 1000 : null;

    const savedState: SavedSessionState = {
      quizId: quiz.id,
      quizTitle: quiz.title,
      isMultiSection: quiz.isMultiSection,
      config,
      questions: preparedQuestions,
      questionIndex: 0,
      optionIndex: 0,
      phase: 'answering',
      results: [],
      currentReview: null,
      remainingMs: initialRemaining,
      questionElapsedMs: 0,
      lastFirstQuestionId: firstId,
      savedAt: Date.now(),
    };

    savePendingSession(savedState);
    setPendingSession(savedState);
    setSessionConfig(config);
    setSessionQuestions(preparedQuestions);
    setSessionResults([]);
    setInitialQuizState(undefined);
    setLastFirstQuestionId(firstId);
    setSessionRunId((prev) => prev + 1);
    setView('quiz');
  };

  const handleStartSession = (config: SessionConfig) => {
    if (!activeQuiz) {
      return;
    }
    const flattened = getConfiguredQuestions(activeQuiz, config);
    if (flattened.length === 0) {
      return;
    }

    const prepared = prepareSessionQuestions(flattened, {
      limit: config.questionLimit,
    });
    startPreparedSession(activeQuiz, config, prepared);
  };

  const handleRetryQuestions = (targetQuestions: QuizQuestion[]) => {
    if (!activeQuiz || targetQuestions.length === 0) {
      return;
    }
    const prepared = prepareSessionQuestions(targetQuestions, {
      avoidFirstQuestionId: lastFirstQuestionId,
    });
    startPreparedSession(activeQuiz, sessionConfig, prepared);
  };

  const handleRetrySession = () => {
    if (!activeQuiz) {
      setView('canvas');
      return;
    }
    const flattened = getConfiguredQuestions(activeQuiz, sessionConfig);
    if (flattened.length === 0) {
      setView('setup');
      return;
    }
    const prepared = prepareSessionQuestions(flattened, {
      limit: sessionConfig.questionLimit,
      avoidFirstQuestionId: lastFirstQuestionId,
    });
    startPreparedSession(activeQuiz, sessionConfig, prepared);
  };

  const handleQuizProgressChange = useCallback(
    (snapshot: QuizProgressSnapshot) => {
      if (!activeQuiz) {
        return;
      }
      const nextSaved: SavedSessionState = {
        ...snapshot,
        quizId: activeQuiz.id,
        quizTitle: activeQuiz.title,
        isMultiSection: activeQuiz.isMultiSection,
        config: sessionConfig,
        questions: sessionQuestions,
        lastFirstQuestionId,
        savedAt: Date.now(),
      };
      savePendingSession(nextSaved);
      setPendingSession(nextSaved);
    },
    [activeQuiz, sessionConfig, sessionQuestions, lastFirstQuestionId],
  );

  const handleCompleteQuiz = (results: QuestionResult[]) => {
    clearPendingSession();
    setPendingSession(null);
    setInitialQuizState(undefined);

    if (activeQuiz && results.length > 0) {
      const correctCount = results.filter((r) => r.isCorrect).length;
      const accuracy = Math.round((correctCount / results.length) * 100);
      setScores(saveQuizScore(activeQuiz.id, accuracy));
    }

    setSessionResults(results);
    setView('result');
  };

  const handleResumePending = () => {
    if (!pendingSession) {
      return;
    }
    const targetQuiz = quizzes.find((q) => q.id === pendingSession.quizId);
    if (!targetQuiz) {
      clearPendingSession();
      setPendingSession(null);
      return;
    }

    setActiveQuizId(targetQuiz.id);
    setSessionConfig(pendingSession.config);
    setSessionQuestions(pendingSession.questions);
    setSessionResults([]);
    setLastFirstQuestionId(
      pendingSession.lastFirstQuestionId ??
        pendingSession.questions[0]?.id ??
        null,
    );
    setInitialQuizState({
      questionIndex: pendingSession.questionIndex,
      optionIndex: pendingSession.optionIndex,
      phase: pendingSession.phase,
      results: pendingSession.results,
      currentReview: pendingSession.currentReview,
      remainingMs: pendingSession.remainingMs,
      questionElapsedMs: pendingSession.questionElapsedMs,
    });
    setSessionRunId((prev) => prev + 1);
    setView('quiz');
  };

  const handleDiscardPending = () => {
    clearPendingSession();
    setPendingSession(null);
    setInitialQuizState(undefined);
  };

  return (
    <div className="min-h-svh bg-[#121210] text-[#E6E3DC]">
      <main className="mx-auto w-full max-w-[640px] px-5 py-12 sm:px-6 sm:py-20">
        {view === 'canvas' && (
          <CanvasView
            quizzes={quizzes}
            scores={scores}
            pendingSession={pendingSession}
            storageError={storageError}
            onImportQuiz={handleImportQuiz}
            onOpenQuiz={handleOpenQuiz}
            onDeleteQuiz={handleDeleteQuiz}
            onResumePending={handleResumePending}
            onDiscardPending={handleDiscardPending}
          />
        )}

        {view === 'setup' && activeQuiz && (
          <SetupView
            key={activeQuiz.id}
            quiz={activeQuiz}
            onBack={() => setView('canvas')}
            onStart={handleStartSession}
          />
        )}

        {view === 'quiz' && activeQuiz && (
          <QuizView
            key={sessionRunId}
            questions={sessionQuestions}
            isMultiSection={activeQuiz.isMultiSection}
            hideRemainingOptions={sessionConfig.hideRemainingOptions}
            timerSeconds={sessionConfig.timerSeconds}
            useQuestionTimers={sessionConfig.useQuestionTimers}
            initialState={initialQuizState}
            onProgressChange={handleQuizProgressChange}
            onExit={() => setView('setup')}
            onComplete={handleCompleteQuiz}
          />
        )}

        {view === 'result' && activeQuiz && (
          <ResultView
            quizTitle={activeQuiz.title}
            results={sessionResults}
            sectionsOrder={activeQuiz.sections}
            timerEnabled={sessionQuestions.some(
              (q) => getQuestionTimerSeconds(q, sessionConfig) !== null,
            )}
            defaultTimerSeconds={activeQuiz.defaultTimerSeconds}
            onRetryQuestions={handleRetryQuestions}
            onRetrySession={handleRetrySession}
            onBackToCanvas={() => {
              setSessionResults([]);
              setView('canvas');
            }}
          />
        )}
      </main>
    </div>
  );
}

export default App;
