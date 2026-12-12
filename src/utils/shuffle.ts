import type { QuizQuestion } from '../types/quiz';

/**
 * Menghasilkan bilangan bulat acak seragam di rentang [0, maxExclusive)
 * menggunakan crypto.getRandomValues dengan rejection sampling bebas bias.
 */
function getSecureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) {
    return 0;
  }

  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const range = 0x100000000;
    const limit = range - (range % maxExclusive);
    const buffer = new Uint32Array(1);
    let value: number;
    do {
      crypto.getRandomValues(buffer);
      value = buffer[0];
    } while (value >= limit);
    return value % maxExclusive;
  }

  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Mengacak elemen array secara tidak bias menggunakan algoritma Fisher-Yates
 * berbasis crypto.getRandomValues tanpa memutasi array asal.
 */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = getSecureRandomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Menyusun ulang soal teracak agar section yang sama tidak muncul >2 kali
 * berturut-turut selama masih ada stok soal dari section lain.
 */
function applySectionAntiClumping(
  questions: readonly QuizQuestion[],
): QuizQuestion[] {
  if (questions.length <= 2) {
    return [...questions];
  }

  const counts = new Map<string, number>();
  for (const q of questions) {
    counts.set(q.sectionId, (counts.get(q.sectionId) ?? 0) + 1);
  }

  if (counts.size <= 1) {
    return [...questions];
  }

  const remaining = [...questions];
  const result: QuizQuestion[] = [];

  while (remaining.length > 0) {
    const len = result.length;
    const bannedSection =
      len >= 2 && result[len - 1].sectionId === result[len - 2].sectionId
        ? result[len - 1].sectionId
        : null;

    let forcedSection: string | null = null;
    for (const [secId, count] of counts.entries()) {
      if (count <= 0 || secId === bannedSection) {
        continue;
      }
      const otherRemaining = remaining.length - count;
      if (count > 2 * otherRemaining) {
        forcedSection = secId;
        break;
      }
    }

    let pickedIdx = -1;
    if (forcedSection !== null) {
      pickedIdx = remaining.findIndex((q) => q.sectionId === forcedSection);
    }

    if (pickedIdx === -1 && bannedSection !== null) {
      pickedIdx = remaining.findIndex((q) => q.sectionId !== bannedSection);
    }

    if (pickedIdx === -1) {
      pickedIdx = 0;
    }

    const [picked] = remaining.splice(pickedIdx, 1);
    counts.set(picked.sectionId, (counts.get(picked.sectionId) ?? 1) - 1);
    result.push(picked);
  }

  return result;
}

function countSectionRunsOverTwo(questions: readonly QuizQuestion[]): number {
  let violations = 0;
  for (let i = 2; i < questions.length; i++) {
    if (
      questions[i].sectionId === questions[i - 1].sectionId &&
      questions[i].sectionId === questions[i - 2].sectionId
    ) {
      violations += 1;
    }
  }
  return violations;
}

/**
 * Mencegah soal pertama sesi baru sama dengan soal pertama sesi sebelumnya
 * (jika jumlah soal > 1), sambil menjaga batasan anti-klaster bagian.
 */
function avoidRepeatOpeningQuestion(
  questions: readonly QuizQuestion[],
  avoidFirstQuestionId?: string | null,
): QuizQuestion[] {
  if (
    !avoidFirstQuestionId ||
    questions.length <= 1 ||
    questions[0].id !== avoidFirstQuestionId
  ) {
    return [...questions];
  }

  const candidateIndices: number[] = [];
  for (let i = 1; i < questions.length; i++) {
    if (questions[i].id !== avoidFirstQuestionId) {
      candidateIndices.push(i);
    }
  }

  if (candidateIndices.length === 0) {
    return [...questions];
  }

  const baselineViolations = countSectionRunsOverTwo(questions);
  const safeIndices: number[] = [];

  for (const idx of candidateIndices) {
    const swapped = [...questions];
    [swapped[0], swapped[idx]] = [swapped[idx], swapped[0]];
    if (countSectionRunsOverTwo(swapped) <= baselineViolations) {
      safeIndices.push(idx);
    }
  }

  const pool = safeIndices.length > 0 ? safeIndices : candidateIndices;
  const chosenIdx = pool[getSecureRandomInt(pool.length)];
  const next = [...questions];
  [next[0], next[chosenIdx]] = [next[chosenIdx], next[0]];
  return next;
}

/**
 * Mengacak opsi setiap soal dan memastikan indeks posisi jawaban benar
 * tidak berulang di indeks yang sama >2 kali berturut-turut (untuk soal >2 opsi).
 */
function shuffleOptionsWithAntiClump(
  questions: readonly QuizQuestion[],
): QuizQuestion[] {
  let prev1CorrectIndex = -1;
  let prev2CorrectIndex = -1;

  return questions.map((question) => {
    const shuffledOptions = shuffleArray(question.options);
    let correctIndex = shuffledOptions.findIndex((opt) => opt.correct);

    if (
      shuffledOptions.length > 2 &&
      correctIndex >= 0 &&
      prev1CorrectIndex === prev2CorrectIndex &&
      correctIndex === prev1CorrectIndex
    ) {
      const alternativeIndices: number[] = [];
      for (let i = 0; i < shuffledOptions.length; i++) {
        if (i !== correctIndex) {
          alternativeIndices.push(i);
        }
      }
      if (alternativeIndices.length > 0) {
        const targetIndex =
          alternativeIndices[getSecureRandomInt(alternativeIndices.length)];
        [shuffledOptions[correctIndex], shuffledOptions[targetIndex]] = [
          shuffledOptions[targetIndex],
          shuffledOptions[correctIndex],
        ];
        correctIndex = targetIndex;
      }
    }

    prev2CorrectIndex = prev1CorrectIndex;
    prev1CorrectIndex = correctIndex;

    return {
      ...question,
      options: shuffledOptions,
    };
  });
}

export interface PrepareSessionOptions {
  avoidFirstQuestionId?: string | null;
  limit?: number | null;
}

/**
 * Pipeline pengacakan global anti-klaster:
 * 1. Pengacakan datar global (Fisher-Yates + crypto.getRandomValues)
 * 2. Anti-klaster section (maks 2 berturut-turut)
 * 3. Anti-repeat soal pembuka
 * 4. Pengacakan opsi + anti-klaster posisi jawaban benar
 * 5. Pemotongan batas jumlah soal (jika diatur)
 */
export function prepareSessionQuestions(
  flattenedQuestions: readonly QuizQuestion[],
  options?: PrepareSessionOptions,
): QuizQuestion[] {
  if (flattenedQuestions.length === 0) {
    return [];
  }

  const globallyShuffled = shuffleArray(flattenedQuestions);
  const sectionBalanced = applySectionAntiClumping(globallyShuffled);
  const openingAdjusted = avoidRepeatOpeningQuestion(
    sectionBalanced,
    options?.avoidFirstQuestionId,
  );
  const withShuffledOptions = shuffleOptionsWithAntiClump(openingAdjusted);

  const limit = options?.limit;
  if (
    typeof limit === 'number' &&
    Number.isFinite(limit) &&
    limit > 0 &&
    limit < withShuffledOptions.length
  ) {
    return withShuffledOptions.slice(0, Math.floor(limit));
  }

  return withShuffledOptions;
}
