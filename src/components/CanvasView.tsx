import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type {
  QuizScoreRecord,
  QuizSet,
  SavedSessionState,
} from '../types/quiz';
import {
  EXAMPLE_QUIZ_JSON,
  QuizValidationError,
  parseAndNormalizeQuiz,
} from '../utils/normalizer';

interface CanvasViewProps {
  quizzes: QuizSet[];
  scores: Record<string, QuizScoreRecord>;
  pendingSession: SavedSessionState | null;
  storageError: string | null;
  onImportQuiz: (quiz: QuizSet) => void;
  onOpenQuiz: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => void;
  onResumePending: () => void;
  onDiscardPending: () => void;
}

type ImportMode = 'file' | 'paste';

export function CanvasView({
  quizzes,
  scores,
  pendingSession,
  storageError,
  onImportQuiz,
  onOpenQuiz,
  onDeleteQuiz,
  onResumePending,
  onDiscardPending,
}: CanvasViewProps) {
  const [showImporter, setShowImporter] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode>('file');
  const [pastedJson, setPastedJson] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedExample, setCopiedExample] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const isEmpty = quizzes.length === 0;
  const importerVisible = isEmpty || showImporter;

  const processRawJson = (rawText: string, fileName?: string) => {
    setImportError(null);
    try {
      const normalized = parseAndNormalizeQuiz(rawText, fileName);
      setPastedJson('');
      setShowImporter(false);
      onImportQuiz(normalized);
    } catch (err) {
      if (err instanceof QuizValidationError) {
        setImportError(err.message);
      } else {
        setImportError('Terjadi kesalahan saat memproses data JSON.');
      }
    }
  };

  const handleFile = async (file: File) => {
    if (
      file.type &&
      file.type !== 'application/json' &&
      !file.name.toLowerCase().endsWith('.json')
    ) {
      setImportError('Format berkas harus berekstensi .json.');
      return;
    }

    try {
      const text = await file.text();
      processRawJson(text, file.name);
    } catch {
      setImportError('Gagal membaca berkas dari perangkat.');
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void handleFile(file);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handlePasteSubmit = () => {
    processRawJson(pastedJson);
  };

  const handleCopyExample = async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(EXAMPLE_QUIZ_JSON);
      copied = true;
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = EXAMPLE_QUIZ_JSON;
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
      setCopiedExample(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedExample(false);
      }, 2000);
    }
  };

  return (
    <div className="space-y-10">
      {pendingSession && (
        <div
          aria-label="Sesi tertunda"
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b border-[#282824] pb-4 text-[13.5px]"
        >
          <p className="min-w-0 text-[#8E8B82]">
            <span>Sesi tertunda: </span>
            <span className="text-[#E6E3DC]">{pendingSession.quizTitle}</span>{' '}
            <span className="font-mono text-[12px] text-[#8E8B82] tabular-nums">
              ({pendingSession.questionIndex + 1} /{' '}
              {pendingSession.questions.length})
            </span>
          </p>

          <div className="flex shrink-0 items-center gap-4 font-mono text-[12px]">
            <button
              type="button"
              onClick={onResumePending}
              className="ui-transition text-[#E6E3DC] underline decoration-[#57554F] underline-offset-4 hover:decoration-[#E6E3DC]"
            >
              Lanjutkan
            </button>
            <button
              type="button"
              onClick={onDiscardPending}
              className="ui-transition text-[#8E8B82] hover:text-[#D67067]"
            >
              Buang
            </button>
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#282824] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-serif text-[26px] font-medium tracking-tight text-[#E6E3DC] sm:text-[28px]">
            Kanvas Kuis
          </h1>
          <p className="text-[14px] text-[#8E8B82]">
            {isEmpty
              ? 'Impor berkas JSON atau tempel data soal untuk memulai sesi baca.'
              : 'Pilih set latihan tersimpan atau tambahkan berkas JSON baru.'}
          </p>
        </div>

        {!isEmpty && (
          <button
            type="button"
            onClick={() => {
              setImportError(null);
              setShowImporter((prev) => !prev);
            }}
            className="ui-transition rounded-[3px] border border-[#282824] px-3.5 py-1.5 text-[13px] font-medium text-[#E6E3DC] hover:border-[#8E8B82] hover:bg-[#1A1A17]"
          >
            {showImporter ? 'Tutup' : 'Tambah JSON'}
          </button>
        )}
      </header>

      {storageError && (
        <div
          role="alert"
          className="border-l border-[#D67067] pl-4 py-1 text-[13.5px] text-[#D67067]"
        >
          {storageError}
        </div>
      )}

      {importerVisible && (
        <section className="space-y-5 border-b border-[#282824] pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Metode impor JSON"
              className="flex items-center gap-5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={importMode === 'file'}
                onClick={() => {
                  setImportMode('file');
                  setImportError(null);
                }}
                className={`ui-transition border-b pb-1 text-[13.5px] font-medium ${
                  importMode === 'file'
                    ? 'border-[#E6E3DC] text-[#E6E3DC]'
                    : 'border-transparent text-[#8E8B82] hover:text-[#E6E3DC]'
                }`}
              >
                Unggah File (.json)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={importMode === 'paste'}
                onClick={() => {
                  setImportMode('paste');
                  setImportError(null);
                }}
                className={`ui-transition border-b pb-1 text-[13.5px] font-medium ${
                  importMode === 'paste'
                    ? 'border-[#E6E3DC] text-[#E6E3DC]'
                    : 'border-transparent text-[#8E8B82] hover:text-[#E6E3DC]'
                }`}
              >
                Tempel JSON
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyExample()}
              className="ui-transition font-mono text-[12px] text-[#8E8B82] hover:text-[#E6E3DC]"
            >
              {copiedExample
                ? 'Contoh Format Tersalin'
                : 'Salin Contoh Format JSON'}
            </button>
          </div>

          {importMode === 'file' ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`ui-transition flex min-h-[156px] cursor-pointer flex-col items-center justify-center rounded-[3px] border border-dashed px-6 py-8 text-center ${
                isDragging
                  ? 'border-[#E6E3DC] bg-[#1A1A17]'
                  : 'border-[#282824] hover:border-[#8E8B82] hover:bg-[#1A1A17]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <p className="text-[14.5px] font-medium text-[#E6E3DC]">
                Pilih berkas JSON atau seret ke area ini
              </p>
              <p className="mt-1.5 text-[12.5px] text-[#8E8B82]">
                Mendukung struktur multi-bagian, daftar soal datar, atau array
                soal.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                value={pastedJson}
                onChange={(e) => {
                  setPastedJson(e.target.value);
                  if (importError) {
                    setImportError(null);
                  }
                }}
                rows={9}
                spellCheck={false}
                placeholder='{"title": "Judul Kuis", "questions": [...]}'
                className="ui-transition w-full resize-y rounded-[3px] border border-[#282824] bg-[#1A1A17] p-4 font-mono text-[12.5px] leading-[1.6] text-[#E6E3DC] placeholder-[#57554F] focus:border-[#8E8B82] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={pastedJson.trim().length === 0}
                  onClick={handlePasteSubmit}
                  className="ui-transition rounded-[3px] bg-[#E6E3DC] px-4 py-1.5 text-[13.5px] font-medium text-[#121210] hover:opacity-90 disabled:opacity-40"
                >
                  Muat JSON
                </button>
              </div>
            </div>
          )}

          {importError && (
            <div
              role="alert"
              className="border-l border-[#D67067] pl-4 py-1 text-[13.5px] text-[#D67067]"
            >
              {importError}
            </div>
          )}
        </section>
      )}

      {!isEmpty && (
        <section
          aria-label="Daftar set kuis tersimpan"
          className="divide-y divide-[#282824] border-b border-[#282824]"
        >
          {quizzes.map((quiz) => {
            const lastScore = scores[quiz.id];
            return (
              <div
                key={quiz.id}
                className="ui-transition -mx-2 flex flex-wrap items-center justify-between gap-4 px-2 py-4 hover:bg-[#1A1A17]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="truncate font-serif text-[18px] font-medium text-[#E6E3DC]">
                    {quiz.title}
                  </h2>
                  <p className="font-mono text-[12px] text-[#8E8B82] tabular-nums">
                    {quiz.isMultiSection ? `${quiz.sections.length} bagian · ` : ''}
                    {quiz.totalQuestions} soal
                    {quiz.defaultTimerSeconds !== undefined
                      ? ` · ${quiz.defaultTimerSeconds}d/soal`
                      : quiz.sections.some((sec) =>
                            sec.questions.some(
                              (q) =>
                                typeof q.timerSeconds === 'number' &&
                                q.timerSeconds > 0,
                            ),
                          )
                        ? ' · Timer per soal'
                        : ''}
                    {lastScore !== undefined
                      ? ` · Terakhir ${lastScore.accuracy}%`
                      : ''}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenQuiz(quiz.id)}
                    className="ui-transition rounded-[3px] bg-[#E6E3DC] px-3.5 py-1.5 text-[12.5px] font-medium text-[#121210] hover:opacity-90"
                  >
                    Buka
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteQuiz(quiz.id)}
                    className="ui-transition px-1.5 py-1 font-mono text-[12px] text-[#8E8B82] hover:text-[#D67067]"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
