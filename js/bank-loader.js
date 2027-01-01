(function (root) {
  'use strict';

  var MLLab = (root.MLLab = root.MLLab || {});

  var TOPIC_TO_STRATUM = {
    introduction: 'fundamentals_assessment',
    data_mining: 'fundamentals_assessment',
    model_assessment: 'fundamentals_assessment',
    linear_regression: 'linear_regression',
    clustering: 'clustering',
    decision_tree: 'trees_ensemble',
    random_forest: 'trees_ensemble',
    preprocessing: 'preprocessing',
    svm: 'svm',
    knn: 'knn',
    probabilistic_model: 'probability',
    em: 'probability',
    neural_network: 'neural_network',
    association_rules: 'association_rules',
    other: 'other',
  };

  var STRATUM_ORDER = [
    'fundamentals_assessment',
    'linear_regression',
    'clustering',
    'trees_ensemble',
    'preprocessing',
    'svm',
    'knn',
    'probability',
    'neural_network',
    'association_rules',
    'other',
  ];

  var STRATUM_LABELS_VI = {
    fundamentals_assessment: 'Tổng quan & Đánh giá mô hình',
    linear_regression: 'Hồi quy tuyến tính',
    clustering: 'Phân cụm (Clustering)',
    trees_ensemble: 'Cây quyết định & Ensemble',
    preprocessing: 'Tiền xử lý dữ liệu',
    svm: 'Support Vector Machine (SVM)',
    knn: 'K-Nearest Neighbors (KNN)',
    probability: 'Mô hình xác suất & EM',
    neural_network: 'Mạng nơ-ron nhân tạo (ANN)',
    association_rules: 'Luật kết hợp & Apriori',
    other: 'Nội dung khác',
  };

  var TOPIC_LABELS_VI = {
    introduction: 'Tổng quan Học máy',
    data_mining: 'Tổng quan Khai phá dữ liệu',
    model_assessment: 'Đánh giá mô hình & Tổng quát hóa',
    preprocessing: 'Tiền xử lý dữ liệu',
    linear_regression: 'Hồi quy tuyến tính',
    clustering: 'Phân cụm & K-means',
    knn: 'K-Nearest Neighbors (KNN)',
    decision_tree: 'Cây quyết định',
    random_forest: 'Rừng ngẫu nhiên & Bagging',
    probabilistic_model: 'Mô hình xác suất (Bayes, MLE, MAP)',
    em: 'Expectation Maximization (EM)',
    neural_network: 'Mạng nơ-ron nhân tạo (ANN)',
    svm: 'Support Vector Machine (SVM)',
    association_rules: 'Luật kết hợp & Apriori',
    other: 'Khác / Chưa phân loại',
  };

  var TYPE_LABELS_VI = {
    single_choice: 'Chọn một đáp án',
    multiple_choice: 'Chọn nhiều đáp án',
    true_false: 'Đúng / Sai',
    short_answer: 'Điền đáp án',
    unknown: 'Chưa xác định',
  };

  var DEFAULT_DURATION_SECONDS = {
    final: 60 * 60,
    midterm: 45 * 60,
  };

  function inferExamTypeFromSource(source) {
    var lower = String(source || '').toLowerCase();
    if (lower.indexOf('gk') !== -1 || lower.indexOf('midterm') !== -1) {
      return 'midterm';
    }
    return 'final';
  }

  function formatSourceLabel(source) {
    if (String(source).endsWith('_gk')) {
      var term = source.slice(0, -3);
      var fmtTerm = term.length === 5 ? term.slice(0, 4) + '-' + term.slice(4) : term;
      return 'Giữa kỳ ' + fmtTerm;
    }
    var fmtFinal =
      String(source).length === 5 ? source.slice(0, 4) + '-' + source.slice(4) : source;
    return 'Cuối kỳ ' + fmtFinal;
  }

  function getStratumForTopic(topic) {
    return TOPIC_TO_STRATUM[topic] || 'other';
  }

  MLLab.Constants = {
    TOPIC_TO_STRATUM: TOPIC_TO_STRATUM,
    STRATUM_ORDER: STRATUM_ORDER,
    STRATUM_LABELS_VI: STRATUM_LABELS_VI,
    TOPIC_LABELS_VI: TOPIC_LABELS_VI,
    TYPE_LABELS_VI: TYPE_LABELS_VI,
    DEFAULT_DURATION_SECONDS: DEFAULT_DURATION_SECONDS,
    inferExamTypeFromSource: inferExamTypeFromSource,
    formatSourceLabel: formatSourceLabel,
    getStratumForTopic: getStratumForTopic,
  };

  function countUnescapedSingleDollars(text) {
    var withoutBlock = String(text || '').replace(/\$\$[\s\S]*?\$\$/g, ' ');
    var count = 0;
    for (var i = 0; i < withoutBlock.length; i += 1) {
      if (withoutBlock[i] === '$' && (i === 0 || withoutBlock[i - 1] !== '\\')) {
        count += 1;
      }
    }
    return count;
  }

  function validateQuestionList(questions) {
    var Grading = MLLab.Grading;
    var issues = [];
    var seenIds = new Set();
    var deduplicatedQuestions = [];

    for (var i = 0; i < questions.length; i += 1) {
      var q = questions[i];
      if (!q || typeof q.id !== 'string') continue;

      if (seenIds.has(q.id)) {
        issues.push({
          questionId: q.id,
          source: q.source,
          severity: 'error',
          code: 'duplicate_id',
          message: 'Phát hiện ID trùng lặp "' + q.id + '", bản ghi trùng đã được bỏ qua.',
        });
        continue;
      }
      seenIds.add(q.id);
      deduplicatedQuestions.push(q);

      var normalizedType = Grading.normalizeQuestionType(q.type);
      if (normalizedType === 'unknown') {
        issues.push({
          questionId: q.id,
          source: q.source,
          severity: 'warning',
          code: 'unsupported_type',
          message: 'Câu ' + q.id + ' có loại "' + q.type + '" chưa xác định.',
        });
      }

      if (
        (normalizedType === 'single_choice' ||
          normalizedType === 'multiple_choice' ||
          normalizedType === 'true_false') &&
        (!q.options || q.options.length === 0)
      ) {
        issues.push({
          questionId: q.id,
          source: q.source,
          severity: 'error',
          code: 'missing_options',
          message: 'Câu ' + q.id + ' là câu lựa chọn nhưng thiếu danh sách lựa chọn.',
        });
      }

      if (q.correct_answers && q.correct_answers.length > 0 && normalizedType !== 'short_answer') {
        var optionIds = new Set(
          (q.options || []).map(function (opt) {
            return opt.id;
          }),
        );
        var invalidRefs = q.correct_answers.filter(function (ans) {
          return !optionIds.has(ans);
        });
        if (invalidRefs.length > 0) {
          issues.push({
            questionId: q.id,
            source: q.source,
            severity: 'error',
            code: 'invalid_key_reference',
            message:
              'Câu ' + q.id + ' có đáp án tham chiếu không tồn tại: ' + invalidRefs.join(', ') + '.',
          });
        }
      }

      if (q.has_image && (!q.images || q.images.length === 0)) {
        issues.push({
          questionId: q.id,
          source: q.source,
          severity: 'warning',
          code: 'missing_image',
          message: 'Câu ' + q.id + ' được đánh dấu có hình ảnh nhưng danh sách images rỗng.',
        });
      }

      var textsToCheck = [q.question].concat(
        (q.options || []).map(function (opt) {
          return opt.text;
        }),
      );
      for (var t = 0; t < textsToCheck.length; t += 1) {
        if (countUnescapedSingleDollars(textsToCheck[t]) % 2 !== 0) {
          issues.push({
            questionId: q.id,
            source: q.source,
            severity: 'warning',
            code: 'unbalanced_math',
            message: 'Câu ' + q.id + ' có dấu $ công thức LaTeX chưa cân bằng.',
          });
          break;
        }
      }

      if (q.needs_review) {
        issues.push({
          questionId: q.id,
          source: q.source,
          severity: 'warning',
          code: 'needs_review',
          message: q.review_note || 'Câu ' + q.id + ' được đánh dấu cần kiểm tra dữ liệu.',
        });
      }
    }

    return {
      deduplicatedQuestions: deduplicatedQuestions,
      issues: issues,
    };
  }

  function computeBankVersion(questions) {
    var hash = 2166136261;
    for (var i = 0; i < questions.length; i += 1) {
      var q = questions[i];
      var token =
        q.id +
        ':' +
        q.topic +
        ':' +
        q.tag +
        ':' +
        q.type +
        ':' +
        (q.correct_answers || []).join(',') +
        ':' +
        (q.needs_review ? 1 : 0);
      for (var j = 0; j < token.length; j += 1) {
        hash ^= token.charCodeAt(j);
        hash = Math.imul(hash, 16777619);
      }
    }
    return 'v1-' + questions.length + '-' + (hash >>> 0).toString(16);
  }

  function buildBlueprintsFromQuestions(questions) {
    var bySource = new Map();
    for (var i = 0; i < questions.length; i += 1) {
      var q = questions[i];
      if (!bySource.has(q.source)) bySource.set(q.source, []);
      bySource.get(q.source).push(q);
    }

    var blueprints = [];
    bySource.forEach(function (list, source) {
      var topicDist = {};
      var tagDist = {};
      var typeDist = {};
      for (var j = 0; j < list.length; j += 1) {
        var q = list[j];
        topicDist[q.topic] = (topicDist[q.topic] || 0) + 1;
        tagDist[q.tag] = (tagDist[q.tag] || 0) + 1;
        typeDist[q.type] = (typeDist[q.type] || 0) + 1;
      }
      blueprints.push({
        source: source,
        exam_type: inferExamTypeFromSource(source),
        total_questions: list.length,
        topic_distribution: topicDist,
        tag_distribution: tagDist,
        type_distribution: typeDist,
      });
    });

    return blueprints;
  }

  function buildTagCatalogFromQuestions(questions) {
    var counts = new Map();
    for (var i = 0; i < questions.length; i += 1) {
      var q = questions[i];
      var existing = counts.get(q.tag);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(q.tag, { topic: q.topic, count: 1 });
      }
    }
    return Array.from(counts.entries())
      .map(function (entry) {
        return {
          tag: entry[0],
          topic: entry[1].topic,
          display_name_vi: entry[0],
          question_count: entry[1].count,
        };
      })
      .sort(function (a, b) {
        return b.question_count - a.question_count || a.tag.localeCompare(b.tag);
      });
  }

  function compareSourcesNewestFirst(a, b) {
    var numA = parseInt(String(a).replace(/\D/g, ''), 10) || 0;
    var numB = parseInt(String(b).replace(/\D/g, ''), 10) || 0;
    if (numA !== numB) return numB - numA;
    return String(b).localeCompare(String(a));
  }

  function parseAndValidateBank(
    rawQuestions,
    rawBlueprints,
    rawTagsCatalog,
    rawExtractionReport,
  ) {
    var Grading = MLLab.Grading;
    var validated = validateQuestionList(rawQuestions || []);
    var deduplicatedQuestions = validated.deduplicatedQuestions;
    var issues = validated.issues;

    var questionsById = {};
    var bySource = new Map();
    for (var i = 0; i < deduplicatedQuestions.length; i += 1) {
      var q = deduplicatedQuestions[i];
      questionsById[q.id] = q;
      if (!bySource.has(q.source)) bySource.set(q.source, []);
      bySource.get(q.source).push(q);
    }

    var derivedBlueprints = buildBlueprintsFromQuestions(deduplicatedQuestions);
    var blueprintMap = new Map();
    for (var b = 0; b < derivedBlueprints.length; b += 1) {
      blueprintMap.set(derivedBlueprints[b].source, derivedBlueprints[b]);
    }
    if (Array.isArray(rawBlueprints) && rawBlueprints.length > 0) {
      for (var rb = 0; rb < rawBlueprints.length; rb += 1) {
        blueprintMap.set(rawBlueprints[rb].source, rawBlueprints[rb]);
      }
    }
    var blueprints = Array.from(blueprintMap.values()).sort(function (a, b2) {
      return compareSourcesNewestFirst(a.source, b2.source);
    });

    var tagsCatalog =
      Array.isArray(rawTagsCatalog) && rawTagsCatalog.length > 0
        ? rawTagsCatalog
        : buildTagCatalogFromQuestions(deduplicatedQuestions);

    var tagToTopic = {};
    for (var tc = 0; tc < tagsCatalog.length; tc += 1) {
      tagToTopic[tagsCatalog[tc].tag] = tagsCatalog[tc].topic;
    }

    var sources = Array.from(bySource.entries())
      .sort(function (a, b2) {
        return compareSourcesNewestFirst(a[0], b2[0]);
      })
      .map(function (entry) {
        var source = entry[0];
        var list = entry[1];
        var bp = blueprintMap.get(source);
        var examType = (bp && bp.exam_type) || inferExamTypeFromSource(source);
        var typeDistribution = {};
        var topicDistribution = {};
        var gradableCount = 0;
        var needsReviewCount = 0;
        var unknownCount = 0;

        for (var j = 0; j < list.length; j += 1) {
          var q = list[j];
          var qType = Grading.normalizeQuestionType(q.type);
          typeDistribution[qType] = (typeDistribution[qType] || 0) + 1;
          topicDistribution[q.topic] = (topicDistribution[q.topic] || 0) + 1;
          if (Grading.isQuestionGradable(q)) gradableCount += 1;
          if (q.needs_review) needsReviewCount += 1;
          if (qType === 'unknown') unknownCount += 1;
        }

        return {
          source: source,
          label: formatSourceLabel(source),
          examType: examType,
          totalQuestions: list.length,
          gradableCount: gradableCount,
          needsReviewCount: needsReviewCount,
          unknownCount: unknownCount,
          typeDistribution: typeDistribution,
          topicDistribution: topicDistribution,
          defaultDurationSeconds: DEFAULT_DURATION_SECONDS[examType],
        };
      });

    return {
      questions: deduplicatedQuestions,
      questionsById: questionsById,
      blueprints: blueprints,
      tagsCatalog: tagsCatalog,
      tagToTopic: tagToTopic,
      sources: sources,
      issues: issues,
      extractionReport: rawExtractionReport || null,
      bankVersion: computeBankVersion(deduplicatedQuestions),
    };
  }

  function loadDefaultBank() {
    var payload = root.MLLabBank;
    if (!payload || !Array.isArray(payload.questions)) {
      throw new Error(
        'Không tìm thấy dữ liệu ngân hàng câu hỏi (data/questions-data.js).',
      );
    }
    return parseAndValidateBank(
      payload.questions,
      payload.blueprints,
      payload.tagsCatalog,
      payload.extractionReport,
    );
  }

  MLLab.BankLoader = {
    validateQuestionList: validateQuestionList,
    parseAndValidateBank: parseAndValidateBank,
    loadDefaultBank: loadDefaultBank,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      Constants: MLLab.Constants,
      BankLoader: MLLab.BankLoader,
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
