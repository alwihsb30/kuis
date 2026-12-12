import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  QuestionResult,
  QuizProgressSnapshot,
  QuizQuestion,
} from '../types/quiz';
import { RichText } from '../utils/textRenderer';
import { getQuestionTimerSeconds } from '../utils/timer';

interface QuizViewProps {
  questions: QuizQuestion[];
  isMultiSection: boolean;
  hideRemainingOptions: boolean;
  timerSeconds: number | null;
  useQuestionTimers: boolean;
  initialState?: QuizProgressSnapshot;
  onProgressChange?: (snapshot: QuizProgressSnapshot) => void;
  onExit: () => void;
  onComplete: (results: QuestionResult[]) => void;
}

type QuizPhase = 'answering' | 'review';

const KEYBOARD_DEBOUNCE_MS = 220;

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QuizView({
  questions,
  isMultiSection,
  hideRemainingOptions,
  timerSeconds,
  useQuestionTimers,
  initialState,
  onProgressChange,
  onExit,
  onComplete,
}: QuizViewProps) {
  const [questionIndex, setQuestionIndex] = useState(
    () => initialState?.questionIndex ?? 0,
  );
  const [optionIndex, setOptionIndex] = useState(
    () => initialState?.optionIndex ?? 0,
  );
  const [phase, setPhase] = useState<QuizPhase>(
    () => initialState?.phase ?? 'answering',
  );
  const [results, setResults] = useState<QuestionResult[]>(
    () => initialState?.results ?? [],
  );
  const [currentReview, setCurrentReview] = useState<QuestionResult | null>(
    () => initialState?.currentReview ?? null,
  );
  const [remainingMs, setRemainingMs] = useState<number | null>(() => {
    const startIdx = initialState?.questionIndex ?? 0;
    const startTimer = getQuestionTimerSeconds(questions[startIdx], {
      timerSeconds,
      useQuestionTimers,
    });
    if (startTimer === null) {
      return null;
    }
    if (
      initialState?.remainingMs !== null &&
      initialState?.remainingMs !== undefined
    ) {
      return initialState.remainingMs;
    }
    return startTimer * 1000;
  });

  const exitButtonRef = useRef<HTMLButtonElement | null>(null);
  const skipButtonRef = useRef<HTMLButtonElement | null>(null);
  const flagButtonRef = useRef<HTMLButtonElement | null>(null);

  const reviewEnteredAtRef = useRef<number>(0);

  const questionElapsedMsRef = useRef<number>(
    initialState?.questionElapsedMs ?? 0,
  );
  const remainingMsRef = useRef<number | null>(remainingMs);
  const lastTickAtRef = useRef<number>(0);
  const phaseRef = useRef<QuizPhase>(phase);
  const questionIndexRef = useRef<number>(questionIndex);
  const optionIndexRef = useRef<number>(optionIndex);
  const resultsRef = useRef<QuestionResult[]>(results);
  const currentReviewRef = useRef<QuestionResult | null>(currentReview);
  const onProgressChangeRef = useRef(onProgressChange);

  useEffect(() => {
    if (initialState?.phase === 'review' && reviewEnteredAtRef.current === 0) {
      reviewEnteredAtRef.current = performance.now();
    }
  }, [initialState?.phase]);

  useEffect(() => {
    phaseRef.current = phase;
    questionIndexRef.current = questionIndex;
    optionIndexRef.current = optionIndex;
    resultsRef.current = results;
    currentReviewRef.current = currentReview;
    onProgressChangeRef.current = onProgressChange;
  }, [
    phase,
    questionIndex,
    optionIndex,
    results,
    currentReview,
    onProgressChange,
  ]);

  const currentQuestion = questions[questionIndex];
  const totalQuestions = questions.length;
  const totalOptions = currentQuestion?.options.length ?? 0;
  const currentOption = currentQuestion?.options[optionIndex];
  const isLastOption = optionIndex >= totalOptions - 1;
  const activeTimerSeconds = getQuestionTimerSeconds(currentQuestion, {
    timerSeconds,
    useQuestionTimers,
  });

  const emitProgress = useCallback((snapshot: QuizProgressSnapshot) => {
    onProgressChangeRef.current?.(snapshot);
  }, []);

  const blurIfFocusedAction = () => {
    const activeEl = document.activeElement;
    if (
      activeEl instanceof HTMLButtonElement &&
      activeEl !== exitButtonRef.current
    ) {
      activeEl.blur();
    }
  };

  const enterTimeoutReview = useCallback(() => {
    if (phaseRef.current !== 'answering') {
      return;
    }
    const q = questions[questionIndexRef.current];
    if (!q) {
      return;
    }

    const optIdx = optionIndexRef.current;
    const correctIndex = q.options.findIndex((o) => o.correct);
    const skippedCorrect = correctIndex >= 0 && correctIndex < optIdx;
    const qTimerSeconds = getQuestionTimerSeconds(q, {
      timerSeconds,
      useQuestionTimers,
    });
    const fullDuration =
      qTimerSeconds !== null
        ? Math.max(
            qTimerSeconds * 1000,
            Math.round(questionElapsedMsRef.current),
          )
        : Math.round(questionElapsedMsRef.current);

    const timeoutResult: QuestionResult = {
      question: q,
      optionsOrder: q.options,
      lockedIndex: -1,
      seenIndex: optIdx,
      correctIndex,
      isCorrect: false,
      skippedCorrect,
      timedOut: true,
      flagged: false,
      durationMs: fullDuration,
    };

    remainingMsRef.current = 0;
    phaseRef.current = 'review';
    currentReviewRef.current = timeoutResult;
    setRemainingMs(0);
    reviewEnteredAtRef.current = performance.now();
    blurIfFocusedAction();
    setCurrentReview(timeoutResult);
    setPhase('review');

    emitProgress({
      questionIndex: questionIndexRef.current,
      optionIndex: optIdx,
      phase: 'review',
      results: resultsRef.current,
      currentReview: timeoutResult,
      remainingMs: 0,
      questionElapsedMs: fullDuration,
    });
  }, [questions, timerSeconds, useQuestionTimers, emitProgress]);

  useEffect(() => {
    if (phase !== 'answering') {
      return;
    }

    lastTickAtRef.current = performance.now();

    if (activeTimerSeconds === null) {
      return;
    }

    if (remainingMsRef.current !== null && remainingMsRef.current <= 0) {
      enterTimeoutReview();
      return;
    }

    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - lastTickAtRef.current);
      lastTickAtRef.current = now;
      questionElapsedMsRef.current += delta;

      if (remainingMsRef.current === null) {
        return;
      }

      const nextRemaining = Math.max(0, remainingMsRef.current - delta);
      remainingMsRef.current = nextRemaining;
      setRemainingMs(nextRemaining);

      if (nextRemaining <= 0) {
        window.clearInterval(intervalId);
        enterTimeoutReview();
      }
    }, 50);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [phase, questionIndex, activeTimerSeconds, enterTimeoutReview]);

  const persistCurrentSnapshot = useCallback(() => {
    let elapsed = questionElapsedMsRef.current;
    let rem = remainingMsRef.current;

    if (phaseRef.current === 'answering') {
      const now = performance.now();
      const delta = Math.max(0, now - lastTickAtRef.current);
      lastTickAtRef.current = now;
      elapsed += delta;
      questionElapsedMsRef.current = elapsed;
      if (rem !== null) {
        rem = Math.max(0, rem - delta);
        remainingMsRef.current = rem;
      }
    }

    emitProgress({
      questionIndex: questionIndexRef.current,
      optionIndex: optionIndexRef.current,
      phase: phaseRef.current,
      results: resultsRef.current,
      currentReview: currentReviewRef.current,
      remainingMs: rem,
      questionElapsedMs: Math.round(elapsed),
    });
  }, [emitProgress]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistCurrentSnapshot();
      }
    };

    window.addEventListener('pagehide', persistCurrentSnapshot);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', persistCurrentSnapshot);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [persistCurrentSnapshot]);

  const handleSkip = useCallback(() => {
    if (phase !== 'answering' || isLastOption) {
      return;
    }
    const nextOptionIndex = optionIndex + 1;
    setOptionIndex(nextOptionIndex);
    emitProgress({
      questionIndex,
      optionIndex: nextOptionIndex,
      phase: 'answering',
      results,
      currentReview: null,
      remainingMs: remainingMsRef.current,
      questionElapsedMs: Math.round(questionElapsedMsRef.current),
    });
  }, [phase, isLastOption, optionIndex, questionIndex, results, emitProgress]);

  const handleLock = useCallback(() => {
    if (phase !== 'answering' || !currentQuestion) {
      return;
    }

    const now = performance.now();
    const delta = Math.max(0, now - lastTickAtRef.current);
    lastTickAtRef.current = now;
    const totalElapsedMs = Math.round(questionElapsedMsRef.current + delta);
    questionElapsedMsRef.current = totalElapsedMs;

    let finalRemaining = remainingMsRef.current;
    if (finalRemaining !== null) {
      finalRemaining = Math.max(0, finalRemaining - delta);
      remainingMsRef.current = finalRemaining;
      setRemainingMs(finalRemaining);
    }

    const lockedIndex = optionIndex;
    const correctIndex = currentQuestion.options.findIndex((o) => o.correct);
    const isCorrect = lockedIndex === correctIndex;
    const skippedCorrect = correctIndex >= 0 && correctIndex < lockedIndex;

    const result: QuestionResult = {
      question: currentQuestion,
      optionsOrder: currentQuestion.options,
      lockedIndex,
      seenIndex: lockedIndex,
      correctIndex,
      isCorrect,
      skippedCorrect,
      timedOut: false,
      flagged: false,
      durationMs: totalElapsedMs,
    };

    reviewEnteredAtRef.current = now;
    phaseRef.current = 'review';
    currentReviewRef.current = result;
    blurIfFocusedAction();
    setCurrentReview(result);
    setPhase('review');

    emitProgress({
      questionIndex,
      optionIndex,
      phase: 'review',
      results,
      currentReview: result,
      remainingMs: finalRemaining,
      questionElapsedMs: totalElapsedMs,
    });
  }, [phase, currentQuestion, optionIndex, questionIndex, results, emitProgress]);

  const handleToggleFlag = useCallback(() => {
    if (phase !== 'review' || !currentReview) {
      return;
    }
    const updatedReview: QuestionResult = {
      ...currentReview,
      flagged: !currentReview.flagged,
    };
    setCurrentReview(updatedReview);
    emitProgress({
      questionIndex,
      optionIndex,
      phase: 'review',
      results,
      currentReview: updatedReview,
      remainingMs: remainingMsRef.current,
      questionElapsedMs: Math.round(questionElapsedMsRef.current),
    });
  }, [phase, currentReview, questionIndex, optionIndex, results, emitProgress]);

  const handleNext = useCallback(() => {
    if (phase !== 'review' || !currentReview) {
      return;
    }

    const updatedResults = [...results, currentReview];
    blurIfFocusedAction();

    if (questionIndex + 1 >= totalQuestions) {
      onComplete(updatedResults);
      return;
    }

    const nextIndex = questionIndex + 1;
    const nextTimerSeconds = getQuestionTimerSeconds(questions[nextIndex], {
      timerSeconds,
      useQuestionTimers,
    });
    const nextRemaining =
      nextTimerSeconds !== null ? nextTimerSeconds * 1000 : null;
    remainingMsRef.current = nextRemaining;
    questionElapsedMsRef.current = 0;
    lastTickAtRef.current = performance.now();

    setResults(updatedResults);
    setQuestionIndex(nextIndex);
    setOptionIndex(0);
    setCurrentReview(null);
    setRemainingMs(nextRemaining);
    setPhase('answering');

    emitProgress({
      questionIndex: nextIndex,
      optionIndex: 0,
      phase: 'answering',
      results: updatedResults,
      currentReview: null,
      remainingMs: nextRemaining,
      questionElapsedMs: 0,
    });
  }, [
    phase,
    currentReview,
    results,
    questionIndex,
    totalQuestions,
    questions,
    timerSeconds,
    useQuestionTimers,
    onComplete,
    emitProgress,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const activeEl = document.activeElement;
      const isFocusedOnSecondaryButton =
        activeEl instanceof HTMLButtonElement &&
        (activeEl === exitButtonRef.current ||
          activeEl === skipButtonRef.current ||
          activeEl === flagButtonRef.current);

      if (phase === 'answering') {
        if (event.key === 'ArrowLeft') {
          if (!isLastOption) {
            event.preventDefault();
            handleSkip();
          }
          return;
        }

        if (event.key === 'ArrowRight') {
          event.preventDefault();
          handleLock();
          return;
        }

        if (event.key === 'Enter') {
          if (isFocusedOnSecondaryButton) {
            return;
          }
          event.preventDefault();
          handleLock();
        }
      } else if (phase === 'review') {
        if (event.key.toLowerCase() === 'f') {
          event.preventDefault();
          handleToggleFlag();
          return;
        }

        if (event.key === 'Enter' || event.key === ' ') {
          if (
            activeEl instanceof HTMLButtonElement &&
            (activeEl === exitButtonRef.current ||
              activeEl === flagButtonRef.current)
          ) {
            return;
          }
          event.preventDefault();
          if (
            performance.now() - reviewEnteredAtRef.current <
            KEYBOARD_DEBOUNCE_MS
          ) {
            return;
          }
          handleNext();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    phase,
    isLastOption,
    handleSkip,
    handleLock,
    handleToggleFlag,
    handleNext,
  ]);

  if (!currentQuestion || !currentOption) {
    return null;
  }

  const optionIndicatorText = hideRemainingOptions
    ? `Opsi ${optionIndex + 1}`
    : `Opsi ${optionIndex + 1} dari ${totalOptions}`;

  const timerActive = activeTimerSeconds !== null && activeTimerSeconds > 0;
  const displayTimerSeconds =
    timerActive && remainingMs !== null ? Math.ceil(remainingMs / 1000) : 0;
  const isCriticalTime = timerActive && displayTimerSeconds <= 5;
  const timerWidthPercent =
    timerActive && remainingMs !== null
      ? Math.max(
          0,
          Math.min(100, (remainingMs / (activeTimerSeconds * 1000)) * 100),
        )
      : 0;

  return (
    <div className="space-y-10">
      {timerActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 right-0 left-0 z-50 h-[1px] bg-[#282824]"
        >
          <div
            className="h-full transition-[width] duration-75 ease-linear"
            style={{
              width: `${timerWidthPercent}%`,
              backgroundColor: isCriticalTime
                ? '#D67067'
                : phase === 'review'
                  ? '#57554F'
                  : '#E6E3DC',
            }}
          />
        </div>
      )}

      <header className="flex items-center justify-between gap-4 border-b border-[#282824] pb-4 font-mono text-[12px] text-[#8E8B82] tabular-nums sm:text-[13px]">
        <div className="min-w-0 flex-1">
          {isMultiSection && (
            <span className="block truncate">{currentQuestion.sectionName}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-5">
          {timerActive && (
            <span
              aria-label="Sisa waktu"
              className={
                isCriticalTime
                  ? 'text-[#D67067]'
                  : phase === 'review'
                    ? 'text-[#8E8B82]'
                    : 'text-[#E6E3DC]'
              }
            >
              {formatTimer(displayTimerSeconds)}
            </span>
          )}
          <span className="text-[#E6E3DC]">
            {questionIndex + 1} / {totalQuestions}
          </span>
          <button
            ref={exitButtonRef}
            type="button"
            onClick={() => {
              persistCurrentSnapshot();
              onExit();
            }}
            className="ui-transition text-[#8E8B82] hover:text-[#E6E3DC]"
          >
            Keluar
          </button>
        </div>
      </header>

      <section className="space-y-8">
        <div className="font-serif text-[20px] leading-[1.6] text-[#E6E3DC] sm:text-[23px]">
          <RichText text={currentQuestion.question} />
        </div>

        {phase === 'answering' ? (
          <div className="space-y-6">
            {optionIndex > 0 && (
              <div
                aria-label="Opsi yang telah dilewati"
                className="space-y-2 border-l border-[#282824] pl-5"
              >
                {currentQuestion.options
                  .slice(0, optionIndex)
                  .map((skippedOpt, idx) => (
                    <div
                      key={skippedOpt.id}
                      className="flex items-baseline gap-2.5 text-[14px] leading-[1.5] text-[#57554F] line-through"
                    >
                      <span className="shrink-0 font-mono text-[12px] tabular-nums">
                        {idx + 1}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <RichText text={skippedOpt.text} />
                      </div>
                    </div>
                  ))}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[12px] text-[#8E8B82] tabular-nums">
                <span>{optionIndicatorText}</span>
                {isLastOption && (
                  <span>Opsi terakhir &middot; wajib dikunci</span>
                )}
              </div>

              <div className="border-l-2 border-[#E6E3DC] py-0.5 pl-5 font-sans text-[17px] leading-[1.65] text-[#E6E3DC]">
                <RichText text={currentOption.text} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#282824] pt-5">
              <button
                ref={skipButtonRef}
                type="button"
                disabled={isLastOption}
                onClick={(e) => {
                  if (e.detail > 0) {
                    e.currentTarget.blur();
                  }
                  handleSkip();
                }}
                className="ui-transition inline-flex items-center gap-2 rounded-[3px] border border-[#282824] px-3.5 py-1.5 text-[13.5px] font-medium text-[#E6E3DC] hover:border-[#8E8B82] hover:bg-[#1A1A17] disabled:opacity-35 disabled:hover:border-[#282824] disabled:hover:bg-transparent"
              >
                <span className="font-mono text-[12px] text-[#8E8B82]">
                  &larr;
                </span>
                <span>Lewati</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  if (e.detail > 0) {
                    e.currentTarget.blur();
                  }
                  handleLock();
                }}
                className="ui-transition inline-flex items-center gap-2 rounded-[3px] bg-[#E6E3DC] px-4 py-1.5 text-[13.5px] font-medium text-[#121210] hover:opacity-90"
              >
                <span>Kunci Jawaban</span>
                <span className="font-mono text-[12px] text-[#121210]/65">
                  &crarr;
                </span>
              </button>
            </div>
          </div>
        ) : (
          currentReview && (
            <div className="space-y-6">
              <div
                className={`border-l py-0.5 pl-4 ${
                  currentReview.isCorrect
                    ? 'border-[#6FB98F]'
                    : 'border-[#D67067]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <p
                    className={`font-mono text-[13px] font-medium ${
                      currentReview.isCorrect
                        ? 'text-[#6FB98F]'
                        : 'text-[#D67067]'
                    }`}
                  >
                    {currentReview.timedOut
                      ? 'Waktu Habis'
                      : currentReview.isCorrect
                        ? 'Benar'
                        : 'Salah'}
                  </p>
                  {currentReview.flagged && (
                    <span className="border-l border-[#C8A951] pl-2.5 font-mono text-[12px] text-[#C8A951]">
                      Ditandai
                    </span>
                  )}
                </div>

                {currentReview.skippedCorrect && (
                  <p className="mt-1 text-[13.5px] text-[#8E8B82]">
                    Catatan: jawaban benar sempat terlewat pada opsi sebelumnya.
                  </p>
                )}
              </div>

              <div className="divide-y divide-[#282824] border-y border-[#282824]">
                {currentReview.optionsOrder.map((opt, idx) => {
                  const isLocked =
                    !currentReview.timedOut &&
                    idx === currentReview.lockedIndex;
                  const effectiveReach = currentReview.timedOut
                    ? (currentReview.seenIndex ?? 0)
                    : currentReview.lockedIndex;
                  const isSkipped = idx < effectiveReach;
                  const isCorrectOpt = opt.correct;

                  let lineColor = 'border-transparent';
                  let textColor = 'text-[#8E8B82]';

                  if (isLocked && isCorrectOpt) {
                    lineColor = 'border-[#6FB98F]';
                    textColor = 'text-[#E6E3DC]';
                  } else if (isLocked && !isCorrectOpt) {
                    lineColor = 'border-[#D67067]';
                    textColor = 'text-[#E6E3DC]';
                  } else if (!isLocked && isCorrectOpt) {
                    lineColor = 'border-[#6FB98F]';
                    textColor = 'text-[#E6E3DC]';
                  } else if (isSkipped) {
                    lineColor = 'border-[#282824]';
                    textColor = 'text-[#57554F] line-through';
                  }

                  return (
                    <div
                      key={opt.id}
                      className={`border-l py-3 pl-4 ${lineColor}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div
                          className={`flex min-w-0 flex-1 items-baseline gap-2.5 font-sans text-[15.5px] leading-[1.6] ${textColor}`}
                        >
                          <span className="shrink-0 font-mono text-[12px] text-[#8E8B82] tabular-nums">
                            {idx + 1}.
                          </span>
                          <div className="min-w-0 flex-1">
                            <RichText text={opt.text} />
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 font-mono text-[12px]">
                          {isLocked && (
                            <span
                              className={
                                isCorrectOpt
                                  ? 'text-[#6FB98F]'
                                  : 'text-[#D67067]'
                              }
                            >
                              {isCorrectOpt
                                ? 'Dikunci · Benar'
                                : 'Dikunci · Salah'}
                            </span>
                          )}
                          {!isLocked && isSkipped && isCorrectOpt && (
                            <span className="flex items-center gap-1.5">
                              <span className="text-[#D67067]">Dilewati</span>
                              <span className="text-[#57554F]">&middot;</span>
                              <span className="text-[#6FB98F]">
                                Jawaban benar
                              </span>
                            </span>
                          )}
                          {!isLocked && isSkipped && !isCorrectOpt && (
                            <span className="text-[#57554F]">Dilewati</span>
                          )}
                          {!isLocked && !isSkipped && isCorrectOpt && (
                            <span className="text-[#6FB98F]">
                              Jawaban benar
                            </span>
                          )}
                          {!isLocked && !isSkipped && !isCorrectOpt && (
                            <span className="text-[#57554F]">
                              {currentReview.timedOut && idx === effectiveReach
                                ? 'Belum dikunci'
                                : 'Tidak dibuka'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {currentQuestion.explanation && (
                <div className="space-y-1.5 pt-1">
                  <p className="font-mono text-[12px] text-[#8E8B82]">
                    Penjelasan
                  </p>
                  <div className="text-[15.5px] leading-[1.65] text-[#E6E3DC]">
                    <RichText text={currentQuestion.explanation} />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#282824] pt-5">
                <button
                  ref={flagButtonRef}
                  type="button"
                  aria-pressed={currentReview.flagged}
                  onClick={(e) => {
                    if (e.detail > 0) {
                      e.currentTarget.blur();
                    }
                    handleToggleFlag();
                  }}
                  className={`ui-transition inline-flex items-center gap-2 rounded-[3px] border px-3 py-1.5 text-[13px] ${
                    currentReview.flagged
                      ? 'border-[#C8A951] text-[#C8A951]'
                      : 'border-[#282824] text-[#8E8B82] hover:border-[#8E8B82] hover:text-[#E6E3DC]'
                  }`}
                >
                  <span className="font-mono text-[12px]">F</span>
                  <span>{currentReview.flagged ? 'Ditandai' : 'Tandai'}</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    if (e.detail > 0) {
                      e.currentTarget.blur();
                    }
                    handleNext();
                  }}
                  className="ui-transition inline-flex items-center gap-2 rounded-[3px] bg-[#E6E3DC] px-4 py-1.5 text-[13.5px] font-medium text-[#121210] hover:opacity-90"
                >
                  <span>Lanjut</span>
                  <span className="font-mono text-[12px] text-[#121210]/65">
                    &crarr; / Space
                  </span>
                </button>
              </div>
            </div>
          )
        )}
      </section>
    </div>
  );
}
