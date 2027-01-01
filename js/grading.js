(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  var VALID_TYPES = {
    single_choice: true,
    multiple_choice: true,
    true_false: true,
    short_answer: true,
    unknown: true,
  };

  function normalizeQuestionType(rawType) {
    return VALID_TYPES[rawType] ? rawType : 'unknown';
  }

  function isAnswerEmpty(answer) {
    if (answer === null || answer === undefined) return true;
    if (Array.isArray(answer)) return answer.length === 0;
    return String(answer).trim().length === 0;
  }

  function answersEqual(a, b) {
    if (a === null || a === undefined) {
      return b === null || b === undefined;
    }
    if (b === null || b === undefined) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      var setA = new Set(a);
      return b.every(function (item) {
        return setA.has(item);
      });
    }
    if (typeof a === 'string' && typeof b === 'string') {
      return a === b;
    }
    return false;
  }

  function getUngradableReason(q) {
    var qType = normalizeQuestionType(q.type);
    if (qType === 'unknown' || !q.question || !q.question.trim()) {
      return 'incomplete_or_unknown';
    }

    if (
      (qType === 'single_choice' || qType === 'multiple_choice' || qType === 'true_false') &&
      (!q.options || q.options.length === 0)
    ) {
      return 'incomplete_or_unknown';
    }

    if (!q.correct_answers || q.correct_answers.length === 0) {
      return 'no_answer_key';
    }

    if (qType === 'short_answer') {
      if (!q.short_answer_rules) {
        return 'no_short_answer_policy';
      }
      return null;
    }

    var validOptionIds = new Set(
      q.options.map(function (opt) {
        return opt.id;
      }),
    );
    var allValidRefs = q.correct_answers.every(function (ansId) {
      return validOptionIds.has(ansId);
    });
    if (!allValidRefs) {
      return 'invalid_key_reference';
    }

    if ((qType === 'single_choice' || qType === 'true_false') && q.correct_answers.length !== 1) {
      return 'invalid_key_reference';
    }

    return null;
  }

  function isQuestionGradable(q) {
    return getUngradableReason(q) === null;
  }

  function compareShortAnswer(submitted, expectedList, rules) {
    if (rules.mode === 'numeric') {
      var parsedSubmitted = Number(submitted.trim().replace(',', '.'));
      if (!Number.isFinite(parsedSubmitted)) return false;
      var tolerance = typeof rules.tolerance === 'number' ? rules.tolerance : 1e-6;
      return expectedList.some(function (expected) {
        var parsedExpected = Number(String(expected).trim().replace(',', '.'));
        return (
          Number.isFinite(parsedExpected) &&
          Math.abs(parsedSubmitted - parsedExpected) <= tolerance
        );
      });
    }

    if (rules.mode === 'normalized_text') {
      var normSub = submitted.trim().toLowerCase().replace(/\s+/g, ' ');
      return expectedList.some(function (expected) {
        return String(expected).trim().toLowerCase().replace(/\s+/g, ' ') === normSub;
      });
    }

    return expectedList.indexOf(submitted.trim()) !== -1;
  }

  function gradeQuestion(q, committedAnswer) {
    var reason = getUngradableReason(q);
    if (reason !== null) {
      return {
        questionId: q.id,
        status: 'ungradable',
        earnedPoints: 0,
        maxPoints: 0,
        ungradableReason: reason,
      };
    }

    var maxPoints = typeof q.points === 'number' && q.points > 0 ? q.points : 1;

    if (isAnswerEmpty(committedAnswer)) {
      return {
        questionId: q.id,
        status: 'unanswered',
        earnedPoints: 0,
        maxPoints: maxPoints,
      };
    }

    var isCorrect = false;
    var qType = normalizeQuestionType(q.type);

    if (qType === 'single_choice' || qType === 'true_false') {
      var chosen = Array.isArray(committedAnswer) ? committedAnswer[0] : committedAnswer;
      isCorrect = typeof chosen === 'string' && chosen === q.correct_answers[0];
    } else if (qType === 'multiple_choice') {
      var chosenSet = new Set(Array.isArray(committedAnswer) ? committedAnswer : []);
      var keySet = new Set(q.correct_answers);
      isCorrect =
        chosenSet.size === keySet.size &&
        Array.from(keySet).every(function (keyId) {
          return chosenSet.has(keyId);
        });
    } else if (qType === 'short_answer' && q.short_answer_rules) {
      var textValue = typeof committedAnswer === 'string' ? committedAnswer : '';
      isCorrect = compareShortAnswer(textValue, q.correct_answers, q.short_answer_rules);
    }

    return {
      questionId: q.id,
      status: isCorrect ? 'correct' : 'incorrect',
      earnedPoints: isCorrect ? maxPoints : 0,
      maxPoints: maxPoints,
    };
  }

  function gradeAttempt(attempt, finishedTimestamp) {
    var topicLabels = (MLLab.Constants && MLLab.Constants.TOPIC_LABELS_VI) || {};
    var questionResults = {};
    var earnedPoints = 0;
    var gradableMaxPoints = 0;
    var totalMaxPoints = 0;
    var submittedCount = 0;
    var gradableCount = 0;
    var ungradableCount = 0;
    var correctCount = 0;
    var incorrectCount = 0;
    var unansweredGradableCount = 0;
    var topicMap = new Map();

    for (var i = 0; i < attempt.questions.length; i += 1) {
      var q = attempt.questions[i];
      var record = attempt.answers[q.id];
      var committed = record ? record.committed : null;
      if (!isAnswerEmpty(committed)) {
        submittedCount += 1;
      }

      var qPoints = typeof q.points === 'number' && q.points > 0 ? q.points : 1;
      totalMaxPoints += qPoints;

      var result = gradeQuestion(q, committed);
      questionResults[q.id] = result;

      if (!topicMap.has(q.topic)) {
        topicMap.set(q.topic, {
          totalQuestions: 0,
          gradableSampleSize: 0,
          correctCount: 0,
          incorrectCount: 0,
          unansweredCount: 0,
        });
      }
      var tStat = topicMap.get(q.topic);
      tStat.totalQuestions += 1;

      if (result.status === 'ungradable') {
        ungradableCount += 1;
      } else {
        gradableCount += 1;
        gradableMaxPoints += result.maxPoints;
        earnedPoints += result.earnedPoints;
        tStat.gradableSampleSize += 1;

        if (result.status === 'correct') {
          correctCount += 1;
          tStat.correctCount += 1;
        } else if (result.status === 'incorrect') {
          incorrectCount += 1;
          tStat.incorrectCount += 1;
        } else {
          unansweredGradableCount += 1;
          tStat.unansweredCount += 1;
        }
      }
    }

    var scoringStatus = 'complete';
    if (gradableCount === 0 || gradableMaxPoints === 0) {
      scoringStatus = 'ungraded_no_keys';
    } else if (ungradableCount > 0) {
      scoringStatus = 'partial';
    }

    var rawScoreOn10 =
      gradableMaxPoints > 0 ? (10 * earnedPoints) / gradableMaxPoints : null;
    var scoreOn10 =
      rawScoreOn10 !== null ? Math.round(rawScoreOn10 * 100) / 100 : null;

    var endMs =
      finishedTimestamp !== undefined
        ? finishedTimestamp
        : attempt.finishedAt !== null && attempt.finishedAt !== undefined
          ? attempt.finishedAt
          : Date.now();
    var rawElapsedSeconds = Math.max(0, Math.round((endMs - attempt.startedAt) / 1000));
    var durationUsedSeconds =
      attempt.hasTimer === false || !attempt.durationSeconds
        ? rawElapsedSeconds
        : Math.min(attempt.durationSeconds, rawElapsedSeconds);

    var practiceStats = null;
    if (attempt.studyMode === 'practice') {
      var checkedCount = 0;
      var uncheckedCount = 0;
      var firstCorrectCount = 0;
      var firstIncorrectCount = 0;
      var firstUngradableCount = 0;
      var firstEarnedPoints = 0;

      for (var pi = 0; pi < attempt.questions.length; pi += 1) {
        var pq = attempt.questions[pi];
        var prec = attempt.answers[pq.id];
        var qRes = questionResults[pq.id];
        if (prec && prec.practiceCheckCount > 0) {
          checkedCount += 1;
          if (prec.firstCheckStatus === 'correct') {
            firstCorrectCount += 1;
            firstEarnedPoints += qRes ? qRes.maxPoints : 1;
          } else if (prec.firstCheckStatus === 'incorrect') {
            firstIncorrectCount += 1;
          } else {
            firstUngradableCount += 1;
          }
        } else {
          uncheckedCount += 1;
        }
      }

      var firstRawScore =
        gradableMaxPoints > 0 ? (10 * firstEarnedPoints) / gradableMaxPoints : null;
      practiceStats = {
        checkedCount: checkedCount,
        uncheckedCount: uncheckedCount,
        firstCorrectCount: firstCorrectCount,
        firstIncorrectCount: firstIncorrectCount,
        firstUngradableCount: firstUngradableCount,
        firstScoreOn10: firstRawScore !== null ? Math.round(firstRawScore * 100) / 100 : null,
      };
    }

    var topicStats = Array.from(topicMap.entries())
      .map(function (entry) {
        var topic = entry[0];
        var stat = entry[1];
        return {
          topic: topic,
          label: topicLabels[topic] || topic,
          totalQuestions: stat.totalQuestions,
          gradableSampleSize: stat.gradableSampleSize,
          correctCount: stat.correctCount,
          incorrectCount: stat.incorrectCount,
          unansweredCount: stat.unansweredCount,
          accuracyPercent:
            stat.gradableSampleSize > 0
              ? Math.round((stat.correctCount / stat.gradableSampleSize) * 1000) / 10
              : null,
        };
      })
      .sort(function (a, b) {
        return b.totalQuestions - a.totalQuestions || a.topic.localeCompare(b.topic);
      });

    return {
      scoringStatus: scoringStatus,
      earnedPoints: earnedPoints,
      gradableMaxPoints: gradableMaxPoints,
      totalMaxPoints: totalMaxPoints,
      rawScoreOn10: rawScoreOn10,
      scoreOn10: scoreOn10,
      totalQuestions: attempt.questions.length,
      submittedCount: submittedCount,
      gradableCount: gradableCount,
      ungradableCount: ungradableCount,
      correctCount: correctCount,
      incorrectCount: incorrectCount,
      unansweredGradableCount: unansweredGradableCount,
      durationUsedSeconds: durationUsedSeconds,
      topicStats: topicStats,
      questionResults: questionResults,
      practiceStats: practiceStats,
    };
  }

  MLLab.Grading = {
    normalizeQuestionType: normalizeQuestionType,
    isAnswerEmpty: isAnswerEmpty,
    answersEqual: answersEqual,
    getUngradableReason: getUngradableReason,
    isQuestionGradable: isQuestionGradable,
    gradeQuestion: gradeQuestion,
    gradeAttempt: gradeAttempt,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MLLab.Grading;
  }
})(typeof window !== 'undefined' ? window : globalThis);
