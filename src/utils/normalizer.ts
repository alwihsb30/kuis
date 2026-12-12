import type {
  QuizOption,
  QuizQuestion,
  QuizSection,
  QuizSet,
} from '../types/quiz';

export class QuizValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuizValidationError';
  }
}

export const EXAMPLE_QUIZ_JSON = JSON.stringify(
  {
    title: 'Contoh Kuis Pengetahuan Umum',
    sections: [
      {
        name: 'Geografi',
        questions: [
          {
            question: 'Samudra manakah yang memiliki luas terbesar di Bumi?',
            options: [
              { text: 'Samudra Pasifik', correct: true },
              { text: 'Samudra Atlantik', correct: false },
              { text: 'Samudra Hindia', correct: false },
              { text: 'Samudra Arktik', correct: false },
            ],
            explanation:
              'Samudra Pasifik mencakup sekitar sepertiga dari seluruh permukaan Bumi.',
          },
          {
            question: 'Garis lintang 0 derajat dikenal sebagai garis apa?',
            options: [
              { text: 'Khatulistiwa', correct: true },
              { text: 'Meridian Utama', correct: false },
              { text: 'Garis Balik Utara', correct: false },
            ],
          },
        ],
      },
      {
        name: 'Sains Dasar',
        questions: [
          {
            question: 'Gas apa yang paling melimpah di atmosfer Bumi?',
            options: [
              { text: 'Nitrogen', correct: true },
              { text: 'Oksigen', correct: false },
              { text: 'Karbon dioksida', correct: false },
              { text: 'Argon', correct: false },
            ],
            explanation:
              'Sekitar 78% atmosfer Bumi tersusun atas gas nitrogen.',
          },
          {
            question:
              'Satuan internasional untuk mengukur frekuensi gelombang adalah apa?',
            options: [
              { text: 'Hertz', correct: true },
              { text: 'Joule', correct: false },
              { text: 'Watt', correct: false },
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function generateSetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function ensureUniqueId(preferred: string, usedIds: Set<string>): string {
  let candidate = preferred;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${preferred}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function resolveTitle(rawTitle: unknown, fileName?: string): string {
  if (rawTitle !== undefined && rawTitle !== null) {
    if (typeof rawTitle !== 'string') {
      throw new QuizValidationError("Field 'title' harus berupa teks.");
    }
    const trimmed = rawTitle.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  if (fileName) {
    const cleaned = fileName.replace(/\.json$/i, '').trim();
    if (cleaned.length > 0) {
      return cleaned;
    }
  }

  return 'Kuis Tanpa Judul';
}

function parseOptionalTimerSeconds(
  rawObj: Record<string, unknown>,
  loc: string,
): number | undefined {
  const hasTimerSeconds =
    'timerSeconds' in rawObj &&
    rawObj.timerSeconds !== undefined &&
    rawObj.timerSeconds !== null;
  const hasTimerAlias =
    'timer' in rawObj && rawObj.timer !== undefined && rawObj.timer !== null;

  if (hasTimerSeconds && hasTimerAlias) {
    throw new QuizValidationError(
      `${loc}: tidak dapat menggunakan 'timerSeconds' dan 'timer' secara bersamaan.`,
    );
  }

  if (!hasTimerSeconds && !hasTimerAlias) {
    return undefined;
  }

  const rawValue = hasTimerSeconds ? rawObj.timerSeconds : rawObj.timer;
  const fieldName = hasTimerSeconds ? 'timerSeconds' : 'timer';

  if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
    throw new QuizValidationError(
      `${loc}: field '${fieldName}' harus berupa angka detik.`,
    );
  }

  if (rawValue === 0) {
    return undefined;
  }

  if (!Number.isInteger(rawValue) || rawValue < 1 || rawValue > 3600) {
    throw new QuizValidationError(
      `${loc}: field '${fieldName}' harus berupa bilangan bulat antara 1 hingga 3600 detik.`,
    );
  }

  return rawValue;
}

function validateAndNormalizeQuestion(
  rawQuestion: unknown,
  questionIndex: number,
  sectionId: string,
  sectionName: string,
  locationPrefix: string,
  usedQuestionIds: Set<string>,
): QuizQuestion {
  const loc = `${locationPrefix}Soal #${questionIndex + 1}`;

  if (!isPlainObject(rawQuestion)) {
    throw new QuizValidationError(`${loc}: format soal harus berupa objek.`);
  }

  if (
    typeof rawQuestion.question !== 'string' ||
    rawQuestion.question.trim().length === 0
  ) {
    throw new QuizValidationError(
      `${loc}: field 'question' wajib diisi dan tidak boleh kosong.`,
    );
  }

  if (!Array.isArray(rawQuestion.options)) {
    throw new QuizValidationError(
      `${loc}: field 'options' harus berupa array.`,
    );
  }

  if (rawQuestion.options.length < 2) {
    throw new QuizValidationError(
      `${loc}: minimal harus memiliki 2 pilihan pada 'options' (ditemukan ${rawQuestion.options.length}).`,
    );
  }

  const rawId =
    typeof rawQuestion.id === 'string' && rawQuestion.id.trim().length > 0
      ? rawQuestion.id.trim()
      : `${sectionId}-q-${questionIndex + 1}`;
  const questionId = ensureUniqueId(rawId, usedQuestionIds);

  let correctCount = 0;
  const options: QuizOption[] = rawQuestion.options.map((rawOpt, optIdx) => {
    const optLoc = `${loc}, Opsi #${optIdx + 1}`;
    if (!isPlainObject(rawOpt)) {
      throw new QuizValidationError(`${optLoc}: format opsi harus berupa objek.`);
    }

    if (typeof rawOpt.text !== 'string' || rawOpt.text.trim().length === 0) {
      throw new QuizValidationError(
        `${optLoc}: field 'text' wajib diisi dan tidak boleh kosong.`,
      );
    }

    if (rawOpt.correct !== undefined && typeof rawOpt.correct !== 'boolean') {
      throw new QuizValidationError(
        `${optLoc}: nilai 'correct' harus berupa boolean (true atau false).`,
      );
    }

    const isCorrect = rawOpt.correct === true;
    if (isCorrect) {
      correctCount += 1;
    }

    return {
      id: `${questionId}-opt-${optIdx + 1}`,
      text: rawOpt.text.trim(),
      correct: isCorrect,
    };
  });

  if (correctCount === 0) {
    throw new QuizValidationError(
      `${loc}: tidak ada opsi dengan 'correct': true (harus tepat 1).`,
    );
  }

  if (correctCount > 1) {
    throw new QuizValidationError(
      `${loc}: ditemukan ${correctCount} opsi dengan 'correct': true (harus tepat 1).`,
    );
  }

  let explanation: string | undefined;
  if (rawQuestion.explanation !== undefined && rawQuestion.explanation !== null) {
    if (typeof rawQuestion.explanation !== 'string') {
      throw new QuizValidationError(
        `${loc}: field 'explanation' harus berupa teks.`,
      );
    }
    const trimmedExplanation = rawQuestion.explanation.trim();
    if (trimmedExplanation.length > 0) {
      explanation = trimmedExplanation;
    }
  }

  const timerSeconds = parseOptionalTimerSeconds(rawQuestion, loc);

  return {
    id: questionId,
    sectionId,
    sectionName,
    question: rawQuestion.question.trim(),
    options,
    ...(explanation !== undefined ? { explanation } : {}),
    ...(timerSeconds !== undefined ? { timerSeconds } : {}),
  };
}

export function normalizeQuizData(data: unknown, fileName?: string): QuizSet {
  const usedSectionIds = new Set<string>();
  const usedQuestionIds = new Set<string>();

  if (Array.isArray(data)) {
    if (data.length === 0) {
      throw new QuizValidationError(
        'Daftar soal kosong. Minimal harus terdapat 1 soal.',
      );
    }

    const title = resolveTitle(undefined, fileName);
    const sectionId = ensureUniqueId('section-1', usedSectionIds);
    const questions = data.map((q, qIdx) =>
      validateAndNormalizeQuestion(
        q,
        qIdx,
        sectionId,
        title,
        '',
        usedQuestionIds,
      ),
    );

    return {
      id: generateSetId(),
      title,
      sections: [
        {
          id: sectionId,
          name: title,
          questions,
        },
      ],
      isMultiSection: false,
      totalQuestions: questions.length,
      createdAt: Date.now(),
    };
  }

  if (!isPlainObject(data)) {
    throw new QuizValidationError(
      'Struktur JSON tidak valid: data utama harus berupa objek atau array soal.',
    );
  }

  const hasSections = 'sections' in data && data.sections !== undefined;
  const hasQuestions = 'questions' in data && data.questions !== undefined;

  if (hasSections && hasQuestions) {
    throw new QuizValidationError(
      "Struktur JSON ambigu: tidak dapat menggunakan 'sections' dan 'questions' secara bersamaan di level utama.",
    );
  }

  const title = resolveTitle(data.title, fileName);
  const defaultTimerSeconds = parseOptionalTimerSeconds(data, 'Level utama');

  if (hasSections) {
    if (!Array.isArray(data.sections)) {
      throw new QuizValidationError("Field 'sections' harus berupa array.");
    }

    if (data.sections.length === 0) {
      throw new QuizValidationError(
        "Field 'sections' kosong. Minimal harus terdapat 1 bagian.",
      );
    }

    let totalQuestions = 0;
    const sections: QuizSection[] = data.sections.map((rawSection, sIdx) => {
      const baseSecLabel = `Bagian #${sIdx + 1}`;
      if (!isPlainObject(rawSection)) {
        throw new QuizValidationError(
          `${baseSecLabel}: format bagian harus berupa objek.`,
        );
      }

      if (
        rawSection.name !== undefined &&
        rawSection.name !== null &&
        typeof rawSection.name !== 'string'
      ) {
        throw new QuizValidationError(
          `${baseSecLabel}: field 'name' harus berupa teks.`,
        );
      }

      const rawName =
        typeof rawSection.name === 'string' ? rawSection.name.trim() : '';
      const sectionName = rawName.length > 0 ? rawName : `Bagian ${sIdx + 1}`;
      const sectionLoc =
        rawName.length > 0
          ? `Bagian #${sIdx + 1} ("${sectionName}"), `
          : `${baseSecLabel}, `;

      if (
        rawSection.id !== undefined &&
        rawSection.id !== null &&
        typeof rawSection.id !== 'string'
      ) {
        throw new QuizValidationError(
          `${baseSecLabel}: field 'id' harus berupa teks.`,
        );
      }

      const rawSecId =
        typeof rawSection.id === 'string' && rawSection.id.trim().length > 0
          ? rawSection.id.trim()
          : `section-${sIdx + 1}`;
      const sectionId = ensureUniqueId(rawSecId, usedSectionIds);

      if (!Array.isArray(rawSection.questions)) {
        throw new QuizValidationError(
          `${sectionLoc}field 'questions' harus berupa array.`,
        );
      }

      if (rawSection.questions.length === 0) {
        throw new QuizValidationError(
          `${sectionLoc}minimal harus terdapat 1 soal pada 'questions'.`,
        );
      }

      const questions = rawSection.questions.map((rawQ, qIdx) =>
        validateAndNormalizeQuestion(
          rawQ,
          qIdx,
          sectionId,
          sectionName,
          sectionLoc,
          usedQuestionIds,
        ),
      );

      totalQuestions += questions.length;

      return {
        id: sectionId,
        name: sectionName,
        questions,
      };
    });

    return {
      id: generateSetId(),
      title,
      sections,
      isMultiSection: sections.length > 1,
      totalQuestions,
      ...(defaultTimerSeconds !== undefined ? { defaultTimerSeconds } : {}),
      createdAt: Date.now(),
    };
  }

  if (hasQuestions) {
    if (!Array.isArray(data.questions)) {
      throw new QuizValidationError("Field 'questions' harus berupa array.");
    }

    if (data.questions.length === 0) {
      throw new QuizValidationError(
        "Field 'questions' kosong. Minimal harus terdapat 1 soal.",
      );
    }

    const sectionId = ensureUniqueId('section-1', usedSectionIds);
    const questions = data.questions.map((rawQ, qIdx) =>
      validateAndNormalizeQuestion(
        rawQ,
        qIdx,
        sectionId,
        title,
        '',
        usedQuestionIds,
      ),
    );

    return {
      id: generateSetId(),
      title,
      sections: [
        {
          id: sectionId,
          name: title,
          questions,
        },
      ],
      isMultiSection: false,
      totalQuestions: questions.length,
      ...(defaultTimerSeconds !== undefined ? { defaultTimerSeconds } : {}),
      createdAt: Date.now(),
    };
  }

  throw new QuizValidationError(
    "Struktur JSON tidak dikenali. Gunakan objek dengan 'sections' atau 'questions', atau langsung array daftar soal.",
  );
}

export function parseAndNormalizeQuiz(
  rawText: string,
  fileName?: string,
): QuizSet {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    throw new QuizValidationError(
      'Konten JSON kosong. Silakan unggah berkas atau tempel teks JSON yang valid.',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'kesalahan sintaks';
    throw new QuizValidationError(`Format JSON tidak valid: ${detail}`);
  }

  return normalizeQuizData(parsed, fileName);
}
