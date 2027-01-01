(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  function getRemainingMs(deadlineAt, now) {
    var ts = now !== undefined ? now : Date.now();
    return Math.max(0, deadlineAt - ts);
  }

  function isDeadlineExpired(deadlineAt, now) {
    var ts = now !== undefined ? now : Date.now();
    return ts >= deadlineAt;
  }

  function formatHMS(totalSeconds) {
    var clamped = Math.max(0, Math.floor(totalSeconds));
    var hours = Math.floor(clamped / 3600);
    var minutes = Math.floor((clamped % 3600) / 60);
    var seconds = clamped % 60;
    return [hours, minutes, seconds]
      .map(function (n) {
        return String(n).padStart(2, '0');
      })
      .join(':');
  }

  function getTimerAlertLevel(remainingMs, durationSeconds) {
    if (remainingMs <= 0) return 'expired';
    var remainingSec = remainingMs / 1000;
    if (remainingSec <= 60) return 'critical_1m';
    var totalMs = Math.max(1000, durationSeconds * 1000);
    var ratio = remainingMs / totalMs;
    if (ratio <= 0.05) return 'warning_5';
    if (ratio <= 0.2) return 'warning_20';
    return 'normal';
  }

  function generateAttemptId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'att_' + crypto.randomUUID();
    }
    return 'att_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function createAttempt(params) {
    var startedAt = params.now !== undefined ? params.now : Date.now();
    var studyMode = params.studyMode === 'practice' ? 'practice' : 'exam';
    var hasTimer = params.hasTimer !== undefined ? Boolean(params.hasTimer) : studyMode === 'exam';
    var durationSeconds = hasTimer ? Math.max(60, Math.round(params.durationSeconds)) : 0;
    var deadlineAt = hasTimer ? startedAt + durationSeconds * 1000 : null;

    var answers = {};
    for (var i = 0; i < params.questions.length; i += 1) {
      answers[params.questions[i].id] = {
        draft: null,
        committed: null,
        updatedAt: startedAt,
        submittedAt: null,
        flagged: false,
        practiceChecked: false,
        practiceCheckCount: 0,
        firstCheckAnswer: null,
        firstCheckStatus: null,
        latestCheckStatus: null,
      };
    }

    return {
      id: params.id || generateAttemptId(),
      title: params.title,
      mode: params.mode,
      studyMode: studyMode,
      hasTimer: hasTimer,
      examType: params.examType,
      source: params.source || null,
      seed: params.seed || null,
      referenceSources: params.referenceSources || null,
      generationConfig: params.generationConfig || null,
      targetDistribution: params.targetDistribution || null,
      actualDistribution: params.actualDistribution || null,
      generationWarnings: params.generationWarnings || null,
      bankVersion: params.bankVersion,
      durationSeconds: durationSeconds,
      submissionPolicy: params.submissionPolicy || 'manual_per_question',
      status: 'active',
      startedAt: startedAt,
      deadlineAt: deadlineAt,
      finishedAt: null,
      questions: params.questions,
      answers: answers,
      revision: 1,
      result: null,
    };
  }

  function isAnswerDirty(record) {
    if (!record) return false;
    return !MLLab.Grading.answersEqual(record.draft, record.committed);
  }

  function getQuestionAnswerState(record) {
    var Grading = MLLab.Grading;
    if (!record) return 'unanswered';
    var hasCommitted = !Grading.isAnswerEmpty(record.committed);
    var hasDraft = !Grading.isAnswerEmpty(record.draft);
    var dirty = isAnswerDirty(record);

    if (hasCommitted && dirty) return 'dirty_after_submit';
    if (hasCommitted) return 'submitted';
    if (hasDraft) return 'draft';
    return 'unanswered';
  }

  function updateDraft(attempt, questionId, draft, now) {
    var ts = now !== undefined ? now : Date.now();
    var hasDeadline = typeof attempt.deadlineAt === 'number';
    if (attempt.status !== 'active' || (hasDeadline && ts >= attempt.deadlineAt)) {
      return attempt;
    }
    var existing = attempt.answers[questionId] || {
      draft: null,
      committed: null,
      updatedAt: ts,
      submittedAt: null,
      flagged: false,
      practiceChecked: false,
      practiceCheckCount: 0,
      firstCheckAnswer: null,
      firstCheckStatus: null,
      latestCheckStatus: null,
    };
    var nextAnswers = Object.assign({}, attempt.answers);
    nextAnswers[questionId] = Object.assign({}, existing, {
      draft: Array.isArray(draft) ? draft.slice() : draft,
      updatedAt: ts,
    });
    return Object.assign({}, attempt, {
      revision: attempt.revision + 1,
      answers: nextAnswers,
    });
  }

  function commitAnswer(attempt, questionId, now) {
    var ts = now !== undefined ? now : Date.now();
    var hasDeadline = typeof attempt.deadlineAt === 'number';
    if (attempt.status !== 'active' || (hasDeadline && ts >= attempt.deadlineAt)) {
      return attempt;
    }
    var existing = attempt.answers[questionId];
    if (!existing) return attempt;

    var nextAnswers = Object.assign({}, attempt.answers);
    nextAnswers[questionId] = Object.assign({}, existing, {
      committed: Array.isArray(existing.draft) ? existing.draft.slice() : existing.draft,
      updatedAt: ts,
      submittedAt: ts,
    });
    return Object.assign({}, attempt, {
      revision: attempt.revision + 1,
      answers: nextAnswers,
    });
  }

  function clearAnswer(attempt, questionId, clearCommitted, now) {
    var ts = now !== undefined ? now : Date.now();
    var hasDeadline = typeof attempt.deadlineAt === 'number';
    if (attempt.status !== 'active' || (hasDeadline && ts >= attempt.deadlineAt)) {
      return attempt;
    }
    var existing = attempt.answers[questionId];
    if (!existing) return attempt;

    var nextAnswers = Object.assign({}, attempt.answers);
    nextAnswers[questionId] = Object.assign({}, existing, {
      draft: null,
      committed: clearCommitted ? null : existing.committed,
      submittedAt: clearCommitted ? null : existing.submittedAt,
      updatedAt: ts,
    });
    return Object.assign({}, attempt, {
      revision: attempt.revision + 1,
      answers: nextAnswers,
    });
  }

  function checkPracticeAnswer(attempt, questionId, now) {
    var Grading = MLLab.Grading;
    var ts = now !== undefined ? now : Date.now();
    var hasDeadline = typeof attempt.deadlineAt === 'number';
    if (attempt.status !== 'active' || (hasDeadline && ts >= attempt.deadlineAt)) {
      return attempt;
    }
    var q = attempt.questions.find(function (item) {
      return item.id === questionId;
    });
    var existing = attempt.answers[questionId];
    if (!q || !existing) return attempt;

    var committedVal = Array.isArray(existing.draft) ? existing.draft.slice() : existing.draft;
    var gradeRes = Grading.gradeQuestion(q, committedVal);
    var isFirstCheck = !existing.practiceCheckCount;

    var nextAnswers = Object.assign({}, attempt.answers);
    nextAnswers[questionId] = Object.assign({}, existing, {
      committed: committedVal,
      updatedAt: ts,
      submittedAt: ts,
      practiceChecked: true,
      practiceCheckCount: (existing.practiceCheckCount || 0) + 1,
      firstCheckAnswer: isFirstCheck ? committedVal : existing.firstCheckAnswer,
      firstCheckStatus: isFirstCheck ? gradeRes.status : existing.firstCheckStatus,
      latestCheckStatus: gradeRes.status,
    });
    return Object.assign({}, attempt, {
      revision: attempt.revision + 1,
      answers: nextAnswers,
    });
  }

  function retryPracticeQuestion(attempt, questionId, now) {
    var ts = now !== undefined ? now : Date.now();
    var hasDeadline = typeof attempt.deadlineAt === 'number';
    if (attempt.status !== 'active' || (hasDeadline && ts >= attempt.deadlineAt)) {
      return attempt;
    }
    var existing = attempt.answers[questionId];
    if (!existing) return attempt;

    var nextAnswers = Object.assign({}, attempt.answers);
    nextAnswers[questionId] = Object.assign({}, existing, {
      draft: null,
      practiceChecked: false,
      updatedAt: ts,
    });
    return Object.assign({}, attempt, {
      revision: attempt.revision + 1,
      answers: nextAnswers,
    });
  }

  function toggleFlag(attempt, questionId, now) {
    var ts = now !== undefined ? now : Date.now();
    if (attempt.status !== 'active') return attempt;
    var existing = attempt.answers[questionId] || {
      draft: null,
      committed: null,
      updatedAt: ts,
      submittedAt: null,
      flagged: false,
    };
    var nextAnswers = Object.assign({}, attempt.answers);
    nextAnswers[questionId] = Object.assign({}, existing, {
      flagged: !existing.flagged,
      updatedAt: ts,
    });
    return Object.assign({}, attempt, {
      revision: attempt.revision + 1,
      answers: nextAnswers,
    });
  }

  function finishAttempt(attempt, reason, now) {
    var Grading = MLLab.Grading;
    if (attempt.status !== 'active' && attempt.result) {
      return attempt;
    }
    var ts = now !== undefined ? now : Date.now();
    var r = reason || 'user_submit';
    var hasDeadline = typeof attempt.deadlineAt === 'number';
    var isExpired = hasDeadline && (r === 'expired' || ts >= attempt.deadlineAt);
    var effectiveEnd = isExpired ? Math.min(ts, attempt.deadlineAt) : ts;

    var nextAnswers = attempt.answers;
    if (attempt.submissionPolicy === 'auto_commit_on_finish') {
      nextAnswers = Object.assign({}, attempt.answers);
      for (var i = 0; i < attempt.questions.length; i += 1) {
        var q = attempt.questions[i];
        var rec = nextAnswers[q.id];
        if (!rec) continue;
        if (
          (!hasDeadline || rec.updatedAt <= attempt.deadlineAt) &&
          !Grading.answersEqual(rec.draft, rec.committed)
        ) {
          nextAnswers[q.id] = Object.assign({}, rec, {
            committed: Array.isArray(rec.draft) ? rec.draft.slice() : rec.draft,
            submittedAt: effectiveEnd,
          });
        }
      }
    }

    var finalizedStatus = isExpired ? 'expired' : 'finished';

    var updatedAttempt = Object.assign({}, attempt, {
      status: finalizedStatus,
      finishedAt: effectiveEnd,
      answers: nextAnswers,
      revision: attempt.revision + 1,
    });
    updatedAttempt.result = Grading.gradeAttempt(updatedAttempt, effectiveEnd);
    return updatedAttempt;
  }

  MLLab.Engine = {
    getRemainingMs: getRemainingMs,
    isDeadlineExpired: isDeadlineExpired,
    formatHMS: formatHMS,
    getTimerAlertLevel: getTimerAlertLevel,
    generateAttemptId: generateAttemptId,
    createAttempt: createAttempt,
    isAnswerDirty: isAnswerDirty,
    getQuestionAnswerState: getQuestionAnswerState,
    updateDraft: updateDraft,
    commitAnswer: commitAnswer,
    clearAnswer: clearAnswer,
    checkPracticeAnswer: checkPracticeAnswer,
    retryPracticeQuestion: retryPracticeQuestion,
    toggleFlag: toggleFlag,
    finishAttempt: finishAttempt,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MLLab.Engine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
