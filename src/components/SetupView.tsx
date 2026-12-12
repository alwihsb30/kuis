import { useState } from 'react';
import type { QuizSet, SessionConfig } from '../types/quiz';

interface SetupViewProps {
  quiz: QuizSet;
  onBack: () => void;
  onStart: (config: SessionConfig) => void;
}

const TIMER_PRESETS = [15, 30, 45] as const;
const LIMIT_PRESETS = [10, 20] as const;

export function SetupView({ quiz, onBack, onStart }: SetupViewProps) {
  const hasQuestionTimers = quiz.sections.some((section) =>
    section.questions.some(
      (q) => typeof q.timerSeconds === 'number' && q.timerSeconds > 0,
    ),
  );
  const defaultTimer =
    typeof quiz.defaultTimerSeconds === 'number' && quiz.defaultTimerSeconds > 0
      ? quiz.defaultTimerSeconds
      : null;

  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>(() =>
    quiz.sections.map((section) => section.id),
  );
  const [hideRemainingOptions, setHideRemainingOptions] = useState(false);

  const [useQuestionTimers, setUseQuestionTimers] = useState(hasQuestionTimers);
  const [timerSeconds, setTimerSeconds] = useState<number | null>(defaultTimer);
  const [customTimerInput, setCustomTimerInput] = useState(() => {
    if (
      !hasQuestionTimers &&
      defaultTimer !== null &&
      !(TIMER_PRESETS as readonly number[]).includes(defaultTimer)
    ) {
      return String(defaultTimer);
    }
    return '';
  });

  const [questionLimit, setQuestionLimit] = useState<number | null>(null);
  const [customLimitInput, setCustomLimitInput] = useState('');

  const selectedSet = new Set(selectedSectionIds);
  const selectedQuestionCount = quiz.sections
    .filter((section) => selectedSet.has(section.id))
    .reduce((total, section) => total + section.questions.length, 0);

  const effectiveLimit =
    questionLimit !== null && selectedQuestionCount > 0
      ? Math.min(questionLimit, selectedQuestionCount)
      : null;

  const activeSessionCount =
    effectiveLimit !== null && effectiveLimit < selectedQuestionCount
      ? effectiveLimit
      : selectedQuestionCount;

  const toggleSection = (sectionId: string) => {
    const nextIds = selectedSectionIds.includes(sectionId)
      ? selectedSectionIds.filter((id) => id !== sectionId)
      : [...selectedSectionIds, sectionId];

    setSelectedSectionIds(nextIds);

    const nextSet = new Set(nextIds);
    const nextCount = quiz.sections
      .filter((section) => nextSet.has(section.id))
      .reduce((total, section) => total + section.questions.length, 0);

    if (questionLimit !== null && nextCount > 0 && questionLimit > nextCount) {
      if (customLimitInput.trim() !== '') {
        setQuestionLimit(nextCount);
        setCustomLimitInput(String(nextCount));
      } else {
        setQuestionLimit(null);
      }
    }
  };

  const allSelected = selectedSectionIds.length === quiz.sections.length;

  const handleToggleAllSections = () => {
    if (allSelected) {
      setSelectedSectionIds([]);
    } else {
      setSelectedSectionIds(quiz.sections.map((s) => s.id));
    }
  };

  const handleSelectTimerPreset = (seconds: number | null) => {
    setUseQuestionTimers(false);
    setTimerSeconds(seconds);
    setCustomTimerInput('');
  };

  const handleSelectJsonTimers = () => {
    setUseQuestionTimers(true);
    setTimerSeconds(defaultTimer);
    setCustomTimerInput('');
  };

  const handleCustomTimerChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    setUseQuestionTimers(false);
    setCustomTimerInput(digitsOnly);
    if (digitsOnly === '') {
      setTimerSeconds(null);
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      const clamped = Math.min(3600, parsed);
      setTimerSeconds(clamped);
      if (clamped !== parsed) {
        setCustomTimerInput(String(clamped));
      }
    } else {
      setTimerSeconds(null);
    }
  };

  const handleSelectLimitPreset = (limit: number | null) => {
    setQuestionLimit(limit);
    setCustomLimitInput('');
  };

  const handleCustomLimitChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    setCustomLimitInput(digitsOnly);
    if (digitsOnly === '') {
      setQuestionLimit(null);
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      const maxAllowed = Math.max(1, selectedQuestionCount);
      const clamped = Math.min(maxAllowed, parsed);
      setQuestionLimit(clamped);
      if (clamped !== parsed && selectedQuestionCount > 0) {
        setCustomLimitInput(String(clamped));
      }
    } else {
      setQuestionLimit(null);
    }
  };

  const handleStart = () => {
    if (selectedQuestionCount === 0) {
      return;
    }
    onStart({
      selectedSectionIds: quiz.isMultiSection
        ? selectedSectionIds
        : quiz.sections.map((s) => s.id),
      hideRemainingOptions,
      timerSeconds,
      useQuestionTimers,
      questionLimit:
        effectiveLimit !== null && effectiveLimit < selectedQuestionCount
          ? effectiveLimit
          : null,
    });
  };

  const isCustomTimerActive =
    !useQuestionTimers && customTimerInput.trim() !== '' && timerSeconds !== null;
  const isCustomLimitActive =
    customLimitInput.trim() !== '' && questionLimit !== null;

  return (
    <div className="space-y-10">
      <header className="space-y-2 border-b border-[#282824] pb-6">
        <p className="font-mono text-[12px] text-[#8E8B82]">Konfigurasi Sesi</p>
        <h1 className="font-serif text-[24px] font-medium tracking-tight text-[#E6E3DC] sm:text-[28px]">
          {quiz.title}
        </h1>
        <p className="font-mono text-[12.5px] text-[#8E8B82] tabular-nums">
          {selectedQuestionCount === 0
            ? '0 soal terpilih'
            : activeSessionCount < selectedQuestionCount
              ? `${activeSessionCount} dari ${selectedQuestionCount} soal terpilih akan dimainkan`
              : `${selectedQuestionCount} soal terpilih${
                  quiz.isMultiSection ? ` dari ${quiz.totalQuestions} total` : ''
                }`}
        </p>
      </header>

      {quiz.sections.length > 1 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-medium text-[#E6E3DC]">
              Pilih Bagian
            </h2>
            <button
              type="button"
              onClick={handleToggleAllSections}
              className="ui-transition font-mono text-[12px] text-[#8E8B82] hover:text-[#E6E3DC]"
            >
              {allSelected ? 'Kosongkan' : 'Pilih semua'}
            </button>
          </div>

          <div className="divide-y divide-[#282824] border-y border-[#282824]">
            {quiz.sections.map((section) => {
              const checked = selectedSet.has(section.id);
              return (
                <label
                  key={section.id}
                  className="ui-transition -mx-2 flex cursor-pointer items-center justify-between gap-4 px-2 py-3 hover:bg-[#1A1A17]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSection(section.id)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`ui-transition flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                        checked
                          ? 'border-[#E6E3DC] bg-[#E6E3DC] text-[#121210]'
                          : 'border-[#57554F] bg-transparent text-transparent'
                      }`}
                    >
                      <svg
                        viewBox="0 0 12 12"
                        className="h-3 w-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          d="M2.5 6.2 5 8.5 9.5 3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="truncate text-[15px] text-[#E6E3DC]">
                      {section.name}
                    </span>
                  </span>

                  <span className="shrink-0 font-mono text-[12px] text-[#8E8B82] tabular-nums">
                    {section.questions.length} soal
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      <section className="divide-y divide-[#282824] border-y border-[#282824]">
        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <span className="text-[14.5px] text-[#E6E3DC]">Timer per soal</span>

          <div
            role="group"
            aria-label="Timer per soal"
            className="flex flex-wrap items-center gap-1.5 font-mono text-[12.5px] tabular-nums"
          >
            <button
              type="button"
              aria-pressed={!useQuestionTimers && timerSeconds === null}
              onClick={() => handleSelectTimerPreset(null)}
              className={`ui-transition rounded-[3px] border px-2.5 py-1 ${
                !useQuestionTimers && timerSeconds === null
                  ? 'border-[#E6E3DC] bg-[#E6E3DC] text-[#121210]'
                  : 'border-[#282824] text-[#8E8B82] hover:border-[#8E8B82] hover:text-[#E6E3DC]'
              }`}
            >
              Mati
            </button>

            {hasQuestionTimers && (
              <button
                type="button"
                aria-pressed={useQuestionTimers}
                onClick={handleSelectJsonTimers}
                className={`ui-transition rounded-[3px] border px-2.5 py-1 ${
                  useQuestionTimers
                    ? 'border-[#E6E3DC] bg-[#E6E3DC] text-[#121210]'
                    : 'border-[#282824] text-[#8E8B82] hover:border-[#8E8B82] hover:text-[#E6E3DC]'
                }`}
              >
                Sesuai JSON
              </button>
            )}

            {TIMER_PRESETS.map((sec) => {
              const active =
                !useQuestionTimers &&
                !isCustomTimerActive &&
                timerSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectTimerPreset(sec)}
                  className={`ui-transition rounded-[3px] border px-2.5 py-1 ${
                    active
                      ? 'border-[#E6E3DC] bg-[#E6E3DC] text-[#121210]'
                      : 'border-[#282824] text-[#8E8B82] hover:border-[#8E8B82] hover:text-[#E6E3DC]'
                  }`}
                >
                  {sec}d
                </button>
              );
            })}

            <label className="inline-flex items-center gap-1">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Timer kustom dalam detik"
                placeholder="Kustom"
                value={customTimerInput}
                onChange={(e) => handleCustomTimerChange(e.target.value)}
                className={`ui-transition w-[72px] rounded-[3px] border bg-[#1A1A17] px-2 py-1 text-center font-mono text-[12.5px] text-[#E6E3DC] placeholder-[#57554F] focus:outline-none ${
                  isCustomTimerActive
                    ? 'border-[#E6E3DC]'
                    : 'border-[#282824] focus:border-[#8E8B82]'
                }`}
              />
              <span className="text-[12px] text-[#8E8B82]">d</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <span className="text-[14.5px] text-[#E6E3DC]">Jumlah soal</span>

          <div
            role="group"
            aria-label="Batas jumlah soal"
            className="flex flex-wrap items-center gap-1.5 font-mono text-[12.5px] tabular-nums"
          >
            <button
              type="button"
              aria-pressed={questionLimit === null}
              onClick={() => handleSelectLimitPreset(null)}
              className={`ui-transition rounded-[3px] border px-2.5 py-1 ${
                questionLimit === null
                  ? 'border-[#E6E3DC] bg-[#E6E3DC] text-[#121210]'
                  : 'border-[#282824] text-[#8E8B82] hover:border-[#8E8B82] hover:text-[#E6E3DC]'
              }`}
            >
              Semua
            </button>

            {LIMIT_PRESETS.map((preset) => {
              const disabled = selectedQuestionCount < preset;
              const active =
                !isCustomLimitActive && !disabled && questionLimit === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => handleSelectLimitPreset(preset)}
                  className={`ui-transition rounded-[3px] border px-2.5 py-1 ${
                    active
                      ? 'border-[#E6E3DC] bg-[#E6E3DC] text-[#121210]'
                      : 'border-[#282824] text-[#8E8B82] hover:border-[#8E8B82] hover:text-[#E6E3DC] disabled:opacity-35 disabled:hover:border-[#282824] disabled:hover:text-[#8E8B82]'
                  }`}
                >
                  {preset}
                </button>
              );
            })}

            <input
              type="text"
              inputMode="numeric"
              disabled={selectedQuestionCount === 0}
              aria-label="Jumlah soal kustom"
              placeholder="Kustom"
              value={customLimitInput}
              onChange={(e) => handleCustomLimitChange(e.target.value)}
              className={`ui-transition w-[72px] rounded-[3px] border bg-[#1A1A17] px-2 py-1 text-center font-mono text-[12.5px] text-[#E6E3DC] placeholder-[#57554F] focus:outline-none disabled:opacity-35 ${
                isCustomLimitActive
                  ? 'border-[#E6E3DC]'
                  : 'border-[#282824] focus:border-[#8E8B82]'
              }`}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 py-4">
          <div className="space-y-0.5">
            <label
              id="hide-remaining-label"
              htmlFor="hide-remaining-toggle"
              className="block text-[14.5px] text-[#E6E3DC]"
            >
              Sembunyikan indikator sisa opsi
            </label>
            <p className="text-[12.5px] text-[#8E8B82]">
              {hideRemainingOptions
                ? 'Menampilkan "Opsi 1" tanpa jumlah total opsi.'
                : 'Menampilkan "Opsi 1 dari 4" pada setiap pilihan.'}
            </p>
          </div>

          <button
            id="hide-remaining-toggle"
            type="button"
            role="switch"
            aria-checked={hideRemainingOptions}
            aria-labelledby="hide-remaining-label"
            onClick={() => setHideRemainingOptions((prev) => !prev)}
            className={`ui-transition flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 ${
              hideRemainingOptions
                ? 'justify-end border-[#E6E3DC] bg-[#E6E3DC]'
                : 'justify-start border-[#282824] bg-[#1A1A17]'
            }`}
          >
            <span
              className={`ui-transition block h-3.5 w-3.5 rounded-full ${
                hideRemainingOptions ? 'bg-[#121210]' : 'bg-[#8E8B82]'
              }`}
            />
          </button>
        </div>
      </section>

      <footer className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onBack}
          className="ui-transition text-[14px] text-[#8E8B82] hover:text-[#E6E3DC]"
        >
          Kembali
        </button>

        <button
          type="button"
          disabled={selectedQuestionCount === 0}
          onClick={handleStart}
          className="ui-transition rounded-[3px] bg-[#E6E3DC] px-5 py-2 text-[14px] font-medium text-[#121210] hover:opacity-90 disabled:opacity-40"
        >
          Mulai
        </button>
      </footer>
    </div>
  );
}
