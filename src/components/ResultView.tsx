import { useEffect, useRef, useState } from 'react';
import type { QuestionResult, QuizQuestion, QuizSection } from '../types/quiz';
import { RichText } from '../utils/textRenderer';

interface ResultViewProps {
  quizTitle: string;
  results: QuestionResult[];
  sectionsOrder: QuizSection[];
  timerEnabled: boolean;
  defaultTimerSeconds?: number;
  onRetryQuestions: (questions: QuizQuestion[]) => void;
  onRetrySession: () => void;
  onBackToCanvas: () => void;
}

function formatAvgSeconds(totalDurationMs: number, count: number): string {
  if (count <= 0) {
    return '0d';
  }
  const avgSec = totalDurationMs / count / 1000;
  return `${avgSec.toFixed(1).replace(/\.0$/, '')}d`;
}

function formatQuestionPreview(text: string): string {
  return text
    .replace(/```(?:[a-zA-Z0-9_+-]*\r?\n)?([\s\S]*?)```/g, ' $1 ')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildExportJson(
  quizTitle: string,
  items: readonly QuestionResult[],
  sectionsOrder: readonly QuizSection[],
  labelSuffix: string,
  defaultTimerSeconds?: number,
): string {
  const mapQuestion = (q: QuizQuestion) => ({
    question: q.question,
    options: q.options.map((opt) => ({
      text: opt.text,
      correct: opt.correct,
    })),
    ...(q.explanation ? { explanation: q.explanation } : {}),
    ...(typeof q.timerSeconds === 'number' && q.timerSeconds > 0
      ? { timerSeconds: q.timerSeconds }
      : {}),
  });

  const timerMeta =
    typeof defaultTimerSeconds === 'number' && defaultTimerSeconds > 0
      ? { timerSeconds: defaultTimerSeconds }
      : {};

  if (sectionsOrder.length > 1) {
    const groupedSections = sectionsOrder
      .map((sec) => {
        const secQuestions = items
          .filter((item) => item.question.sectionId === sec.id)
          .map((item) => mapQuestion(item.question));
        if (secQuestions.length === 0) {
          return null;
        }
        return {
          name: sec.name,
          questions: secQuestions,
        };
      })
      .filter((sec): sec is NonNullable<typeof sec> => sec !== null);

    if (groupedSections.length > 0) {
      return JSON.stringify(
        {
          title: `${quizTitle} (${labelSuffix})`,
          ...timerMeta,
          sections: groupedSections,
        },
        null,
        2,
      );
    }
  }

  return JSON.stringify(
    {
      title: `${quizTitle} (${labelSuffix})`,
      ...timerMeta,
      questions: items.map((item) => mapQuestion(item.question)),
    },
    null,
    2,
  );
}

export function ResultView({
  quizTitle,
  results,
  sectionsOrder,
  timerEnabled,
  defaultTimerSeconds,
  onRetryQuestions,
  onRetrySession,
  onBackToCanvas,
}: ResultViewProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedJson, setCopiedJson] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const total = results.length;
  const correctCount = results.filter((r) => r.isCorrect).length;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const skippedCorrectCount = results.filter((r) => r.skippedCorrect).length;
  const timedOutCount = results.filter((r) => r.timedOut).length;
  const totalDurationMs = results.reduce((sum, r) => sum + r.durationMs, 0);

  const wrongResults = results.filter((r) => !r.isCorrect);
  const flaggedResults = results.filter((r) => r.flagged);
  const flaggedOnlyResults = results.filter((r) => r.isCorrect && r.flagged);
  const wrongOrFlaggedResults = results.filter((r) => !r.isCorrect || r.flagged);

  const sectionStats = sectionsOrder
    .map((sec) => {
      const secResults = results.filter(
        (r) => r.question.sectionId === sec.id,
      );
      if (secResults.length === 0) {
        return null;
      }
      const secCorrect = secResults.filter((r) => r.isCorrect).length;
      const percentage = Math.round((secCorrect / secResults.length) * 100);
      return {
        id: sec.id,
        name: sec.name,
        correct: secCorrect,
        total: secResults.length,
        percentage,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const isMultiSectionSession = sectionStats.length > 1;

  const toggleExpand = (questionId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
    }));
  };

  const hasWrong = wrongResults.length > 0;
  const hasFlagged = flaggedResults.length > 0;
  const hasWrongAndFlaggedOnly = hasWrong && flaggedOnlyResults.length > 0;

  const reviewHeading = hasWrongAndFlaggedOnly
    ? 'Tinjauan Soal Salah & Ditandai'
    : hasWrong
      ? 'Tinjauan Soal Salah'
      : hasFlagged
        ? 'Tinjauan Soal Ditandai'
        : 'Tinjauan Soal';

  const exportButtonLabel = hasWrongAndFlaggedOnly
    ? 'Salin JSON Salah & Ditandai'
    : hasWrong
      ? 'Salin JSON Soal Salah'
      : 'Salin JSON Soal Ditandai';

  const exportSuffix = hasWrongAndFlaggedOnly
    ? 'Salah & Ditandai'
    : hasWrong
      ? 'Soal Salah'
      : 'Soal Ditandai';

  const handleCopyExportJson = async () => {
    if (wrongOrFlaggedResults.length === 0) {
      return;
    }
    const payload = buildExportJson(
      quizTitle,
      wrongOrFlaggedResults,
      sectionsOrder,
      exportSuffix,
      defaultTimerSeconds,
    );

    let copied = false;
    try {
      await navigator.clipboard.writeText(payload);
      copied = true;
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = payload;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }

    if (copied) {
      setCopiedJson(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedJson(false);
      }, 2000);
    }
  };

  return (
    <div className="space-y-10">
      <header className="space-y-2 border-b border-[#282824] pb-6">
        <p className="font-mono text-[12px] text-[#8E8B82]">Evaluasi Sesi</p>
        <h1 className="font-serif text-[24px] font-medium tracking-tight text-[#E6E3DC] sm:text-[28px]">
          {quizTitle}
        </h1>
      </header>

      <section
        aria-label="Ringkasan hasil"
        className="grid grid-cols-2 gap-x-6 gap-y-6 border-b border-[#282824] pb-8 sm:grid-cols-4"
      >
        <div className="space-y-1">
          <p className="font-mono text-[12px] text-[#8E8B82]">Skor Total</p>
          <p className="font-mono text-[22px] font-medium text-[#E6E3DC] tabular-nums">
            {correctCount} / {total}
          </p>
        </div>

        <div className="space-y-1">
          <p className="font-mono text-[12px] text-[#8E8B82]">Akurasi</p>
          <p className="font-mono text-[22px] font-medium text-[#E6E3DC] tabular-nums">
            {accuracy}%
          </p>
        </div>

        <div className="space-y-1">
          <p className="font-mono text-[12px] text-[#8E8B82]">
            Benar Terlewat
          </p>
          <p
            className={`font-mono text-[22px] font-medium tabular-nums ${
              skippedCorrectCount > 0 ? 'text-[#D67067]' : 'text-[#E6E3DC]'
            }`}
          >
            {skippedCorrectCount} soal
          </p>
        </div>

        <div className="space-y-1">
          <p className="font-mono text-[12px] text-[#8E8B82]">
            Rata-rata / Soal
          </p>
          <p className="font-mono text-[22px] font-medium text-[#E6E3DC] tabular-nums">
            {formatAvgSeconds(totalDurationMs, total)}
          </p>
        </div>

        {timerEnabled && (
          <div className="space-y-1">
            <p className="font-mono text-[12px] text-[#8E8B82]">Waktu Habis</p>
            <p
              className={`font-mono text-[22px] font-medium tabular-nums ${
                timedOutCount > 0 ? 'text-[#D67067]' : 'text-[#E6E3DC]'
              }`}
            >
              {timedOutCount} soal
            </p>
          </div>
        )}

        {flaggedResults.length > 0 && (
          <div className="space-y-1">
            <p className="font-mono text-[12px] text-[#8E8B82]">Ditandai</p>
            <p className="font-mono text-[22px] font-medium text-[#C8A951] tabular-nums">
              {flaggedResults.length} soal
            </p>
          </div>
        )}
      </section>

      {isMultiSectionSession && (
        <section className="space-y-4">
          <h2 className="text-[14px] font-medium text-[#E6E3DC]">
            Evaluasi Per Bagian
          </h2>
          <div className="space-y-3">
            {sectionStats.map((sec) => (
              <div key={sec.id} className="flex items-baseline gap-3">
                <span className="max-w-[55%] truncate text-[15px] text-[#E6E3DC]">
                  {sec.name}
                </span>
                <span
                  aria-hidden="true"
                  className="flex-1 border-b border-dotted border-[#282824]"
                />
                <span className="shrink-0 font-mono text-[13px] text-[#8E8B82] tabular-nums">
                  {sec.correct}/{sec.total}
                </span>
                <span className="w-11 shrink-0 text-right font-mono text-[13px] text-[#E6E3DC] tabular-nums">
                  {sec.percentage}%
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[14px] font-medium text-[#E6E3DC]">
            {reviewHeading}
          </h2>

          <div className="flex items-center gap-4 font-mono text-[12px] tabular-nums">
            {wrongOrFlaggedResults.length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyExportJson()}
                className="ui-transition text-[#8E8B82] underline decoration-[#282824] underline-offset-4 hover:text-[#E6E3DC] hover:decoration-[#8E8B82]"
              >
                {copiedJson ? 'JSON Tersalin' : exportButtonLabel}
              </button>
            )}
            <span className="text-[#8E8B82]">
              {wrongOrFlaggedResults.length} soal
            </span>
          </div>
        </div>

        {wrongOrFlaggedResults.length === 0 ? (
          <p className="border-y border-[#282824] py-4 text-[14px] text-[#8E8B82]">
            Tidak ada soal salah atau ditandai pada sesi ini.
          </p>
        ) : (
          <div className="divide-y divide-[#282824] border-y border-[#282824]">
            {wrongOrFlaggedResults.map((item) => {
              const isExpanded = Boolean(expandedIds[item.question.id]);
              const lockedOpt =
                !item.timedOut && item.lockedIndex >= 0
                  ? item.optionsOrder[item.lockedIndex]
                  : undefined;
              const correctOpt = item.optionsOrder[item.correctIndex];

              return (
                <div key={item.question.id}>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(item.question.id)}
                    className="ui-transition -mx-2 flex w-[calc(100%+1rem)] items-start justify-between gap-4 px-2 py-4 text-left hover:bg-[#1A1A17]"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="line-clamp-2 font-serif text-[16.5px] leading-[1.5] text-[#E6E3DC]">
                        {formatQuestionPreview(item.question.question)}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[12px] tabular-nums">
                        {!item.isCorrect ? (
                          <span className="text-[#D67067]">
                            {item.timedOut ? 'Waktu Habis' : 'Salah'}
                          </span>
                        ) : (
                          <span className="text-[#6FB98F]">Benar</span>
                        )}

                        {item.flagged && (
                          <span className="text-[#C8A951]">Ditandai</span>
                        )}

                        {isMultiSectionSession && (
                          <span className="text-[#8E8B82]">
                            {item.question.sectionName}
                          </span>
                        )}

                        {item.skippedCorrect && (
                          <span className="text-[#D67067]">
                            Jawaban benar terlewat
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="shrink-0 pt-0.5 font-mono text-[12px] text-[#8E8B82]">
                      {isExpanded ? 'Tutup' : 'Detail'}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-[#282824] pt-4 pb-5">
                      <div className="font-serif text-[18px] leading-[1.6] text-[#E6E3DC]">
                        <RichText text={item.question.question} />
                      </div>

                      <div className="space-y-3">
                        {item.timedOut && (
                          <div className="border-l border-[#D67067] py-0.5 pl-4">
                            <p className="font-mono text-[12px] text-[#D67067]">
                              Waktu Habis
                            </p>
                            <p className="mt-0.5 text-[14.5px] text-[#8E8B82]">
                              Tidak ada pilihan yang sempat dikunci.
                            </p>
                          </div>
                        )}

                        {!item.isCorrect && !item.timedOut && lockedOpt && (
                          <div className="border-l border-[#D67067] py-0.5 pl-4">
                            <p className="mb-1 font-mono text-[12px] text-[#D67067]">
                              Pilihan Anda
                            </p>
                            <div className="text-[15px] leading-[1.6] text-[#E6E3DC]">
                              <RichText text={lockedOpt.text} />
                            </div>
                          </div>
                        )}

                        {correctOpt && (
                          <div className="border-l border-[#6FB98F] py-0.5 pl-4">
                            <p className="mb-1 font-mono text-[12px] text-[#6FB98F]">
                              Jawaban Benar
                              {item.skippedCorrect ? ' (sempat terlewat)' : ''}
                              {item.isCorrect ? ' · Pilihan Anda' : ''}
                            </p>
                            <div className="text-[15px] leading-[1.6] text-[#E6E3DC]">
                              <RichText text={correctOpt.text} />
                            </div>
                          </div>
                        )}

                        {item.flagged && (
                          <p className="border-l border-[#C8A951] py-0.5 pl-4 font-mono text-[12px] text-[#C8A951]">
                            Ditandai ragu saat tinjauan
                          </p>
                        )}
                      </div>

                      {item.question.explanation && (
                        <div className="space-y-1 border-t border-[#282824] pt-3">
                          <p className="font-mono text-[12px] text-[#8E8B82]">
                            Penjelasan
                          </p>
                          <div className="text-[14.5px] leading-[1.65] text-[#E6E3DC]">
                            <RichText text={item.question.explanation} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#282824] pt-6">
        <button
          type="button"
          onClick={onBackToCanvas}
          className="ui-transition text-[14px] text-[#8E8B82] hover:text-[#E6E3DC]"
        >
          Kembali ke Kanvas
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRetrySession}
            className={`ui-transition rounded-[3px] px-4 py-1.5 text-[13.5px] font-medium ${
              wrongOrFlaggedResults.length === 0
                ? 'bg-[#E6E3DC] text-[#121210] hover:opacity-90'
                : 'border border-[#282824] text-[#E6E3DC] hover:border-[#8E8B82] hover:bg-[#1A1A17]'
            }`}
          >
            Ulangi Sesi
          </button>

          {wrongOrFlaggedResults.length > 0 && (
            <>
              {hasWrong &&
                wrongResults.length < wrongOrFlaggedResults.length && (
                  <button
                    type="button"
                    onClick={() =>
                      onRetryQuestions(
                        wrongResults.map((item) => item.question),
                      )
                    }
                    className="ui-transition rounded-[3px] border border-[#282824] px-3.5 py-1.5 text-[13.5px] font-medium text-[#E6E3DC] hover:border-[#8E8B82] hover:bg-[#1A1A17]"
                  >
                    Ulangi Soal Salah ({wrongResults.length})
                  </button>
                )}

              {hasFlagged &&
                flaggedResults.length < wrongOrFlaggedResults.length && (
                  <button
                    type="button"
                    onClick={() =>
                      onRetryQuestions(
                        flaggedResults.map((item) => item.question),
                      )
                    }
                    className="ui-transition rounded-[3px] border border-[#C8A951]/70 px-3.5 py-1.5 text-[13.5px] font-medium text-[#C8A951] hover:border-[#C8A951] hover:bg-[#1A1A17]"
                  >
                    Ulangi Ditandai ({flaggedResults.length})
                  </button>
                )}

              <button
                type="button"
                onClick={() =>
                  onRetryQuestions(
                    wrongOrFlaggedResults.map((item) => item.question),
                  )
                }
                className="ui-transition rounded-[3px] bg-[#E6E3DC] px-4 py-1.5 text-[13.5px] font-medium text-[#121210] hover:opacity-90"
              >
                {hasWrong && hasFlagged
                  ? 'Ulangi Salah & Ditandai'
                  : hasWrong
                    ? 'Ulangi Soal Salah'
                    : 'Ulangi Soal Ditandai'}
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
